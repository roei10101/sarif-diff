"""Creates the key pairs that sign and encrypt export manifests."""

from cryptography.hazmat.primitives.asymmetric import ec, rsa


def new_signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def new_agreement_key():
    return ec.generate_private_key(ec.SECP256R1())
