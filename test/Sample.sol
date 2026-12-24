// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract TestReward is ERC20 {
    constructor() ERC20("Test reward", "MANV") { _mint(msg.sender, 10000000 ether); }
}
contract Sample is ERC20 {
    constructor() ERC20("Sandbox", "DEMO") { _mint(msg.sender, 1000000 ether); }
}
