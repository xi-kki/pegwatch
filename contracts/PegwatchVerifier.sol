// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Verifies Pegwatch EIP-712 verdicts. REFERENCE ONLY: not audited, not tested on-chain, not deployed.
/// A valid signature shows who published a verdict, not that the verdict is correct.
contract PegwatchVerifier {
    struct Verdict {
        address tokenAddress;
        bool isOfficial;
        string status;
        bool hasGap;
        int32 pegGapBps;
        uint256 fairTradeSizeUsd;
        string marketState;
        string policyVersion;
        uint64 observedAt;
        uint64 expiresAt;
    }

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId)");
    bytes32 private constant VERDICT_TYPEHASH = keccak256(
        "Verdict(address tokenAddress,bool isOfficial,string status,bool hasGap,int32 pegGapBps,uint256 fairTradeSizeUsd,string marketState,string policyVersion,uint64 observedAt,uint64 expiresAt)"
    );
    uint256 private constant HALF_ORDER =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    address public immutable signer;

    constructor(address signer_) {
        require(signer_ != address(0), "zero signer");
        signer = signer_;
    }

    function verify(Verdict calldata v, bytes calldata sig) external view returns (bool) {
        if (block.timestamp >= v.expiresAt || sig.length != 65) return false;
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        if (uint256(s) > HALF_ORDER) return false;
        bytes32 domainSeparator = keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256("Pegwatch"), keccak256("1"), block.chainid)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, _hash(v)));
        address got = ecrecover(digest, uint8(sig[64]), r, s);
        return got != address(0) && got == signer;
    }

    function _hash(Verdict calldata v) private pure returns (bytes32) {
        // Split in two to avoid "stack too deep".
        return keccak256(
            bytes.concat(
                abi.encode(
                    VERDICT_TYPEHASH,
                    v.tokenAddress,
                    v.isOfficial,
                    keccak256(bytes(v.status)),
                    v.hasGap,
                    v.pegGapBps
                ),
                abi.encode(
                    v.fairTradeSizeUsd,
                    keccak256(bytes(v.marketState)),
                    keccak256(bytes(v.policyVersion)),
                    v.observedAt,
                    v.expiresAt
                )
            )
        );
    }
}
