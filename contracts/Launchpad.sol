// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";

struct Terms {
    string name;
    string symbol;
    string cover;
    string metadata;
    uint256 supply;
    uint256 price;
    string rewardSymbol;
    address rewardToken;
    uint256 tokensPerNFT;
}

abstract contract Sale is ERC721Enumerable, ReentrancyGuard {
    address payable public immutable creator;
    uint256 public immutable supply;
    uint256 public immutable price;
    string private metadata;
    uint256 public minted;
    bool public live;
    mapping(address => uint256) public purchased;
    mapping(uint256 => address) public originalBuyer;
    event SaleState(bool active);
    event Purchase(address indexed buyer, uint256 firstId, uint256 quantity);

    constructor(string memory title, string memory ticker, string memory uri, uint256 cap, uint256 cost, address payable owner)
        ERC721(title, ticker) {
        require(bytes(uri).length > 0 && bytes(uri).length <= 512);
        require(cap > 0 && cost <= type(uint256).max / cap);
        creator = owner;
        metadata = uri;
        supply = cap;
        price = cost;
    }

    function _baseURI() internal view override returns (string memory) { return metadata; }

    function setLive(bool active) external {
        require(msg.sender == creator, "Creator only");
        live = active;
        emit SaleState(active);
    }

    function mint(uint256 quantity) external payable nonReentrant {
        require(live && quantity > 0 && quantity <= 20, "Sale closed or invalid amount");
        require(quantity <= supply - minted, "Insufficient supply");
        require(msg.value == price * quantity, "Incorrect payment");
        uint256 first = minted + 1;
        minted += quantity;
        purchased[msg.sender] += quantity;
        for (uint256 i = 0; i < quantity; i++) {
            originalBuyer[first + i] = msg.sender;
            _safeMint(msg.sender, first + i);
        }
        _settle();
        emit Purchase(msg.sender, first, quantity);
    }

    function _settle() internal virtual {}
}

contract FirstCollection is Sale {
    address payable public constant TREASURY = payable(0x81A3ACbe12604199977c5744B7fF29DEC197f85a);

    constructor(string memory uri, uint256 cost, address payable owner)
        Sale("First Collection", "MNV", uri, 10_000, cost, owner) {
        require(cost > 0);
    }

    function contractURI() external view returns (string memory) {
        return string.concat(_baseURI(), "collection");
    }

    function _settle() internal override {
        (bool sent,) = TREASURY.call{value: msg.value}("");
        require(sent, "Treasury transfer failed");
    }
}

contract Drop is Sale {
    Terms private terms;
    event Withdrawal(uint256 value);

    constructor(Terms memory t, address payable owner)
        Sale(t.name, t.symbol, t.metadata, t.supply, t.price, owner) {
        require(bytes(t.name).length > 0 && bytes(t.name).length <= 80);
        require(bytes(t.symbol).length > 0 && bytes(t.symbol).length <= 12);
        require(bytes(t.cover).length > 0 && bytes(t.cover).length <= 512);
        require(bytes(t.rewardSymbol).length > 0 && bytes(t.rewardSymbol).length <= 12);
        require(t.rewardToken.code.length > 0, "Missing token contract");
        require(keccak256(bytes(IERC20Metadata(t.rewardToken).symbol())) == keccak256(bytes(t.rewardSymbol)), "Token symbol mismatch");
        require(t.tokensPerNFT > 0 && t.tokensPerNFT <= type(uint256).max / t.supply);
        terms = t;
    }

    function details() external view returns (Terms memory) { return terms; }

    function withdraw() external nonReentrant {
        require(msg.sender == creator, "Creator only");
        uint256 value = address(this).balance;
        require(value > 0);
        (bool ok,) = creator.call{value: value}("");
        require(ok);
        emit Withdrawal(value);
    }
}

contract Launchpad {
    address[] public drops;
    address public operator = msg.sender;
    address public firstDrop;
    event Created(address indexed drop, address indexed creator);
    function count() external view returns (uint256) { return drops.length; }
    function create(Terms calldata terms) external returns (address) {
        return _register(address(new Drop(terms, payable(msg.sender))));
    }

    function createFirst(string calldata uri, uint256 priceWei, uint256 deadline) external returns (address) {
        require(block.timestamp <= deadline, "Quote expired");
        require(msg.sender == operator && firstDrop == address(0), "First collection restricted");
        firstDrop = address(new FirstCollection(uri, priceWei, payable(msg.sender)));
        return _register(firstDrop);
    }

    function _register(address drop) private returns (address) {
        drops.push(drop);
        emit Created(drop, msg.sender);
        return drop;
    }
}
