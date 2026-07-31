import os
from base64 import b64decode
from binascii import unhexlify

from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

key_hex = os.getenv("PASSWORD_HEX_KEY")
iv_hex = os.getenv("PASSWORD_IVHEX")
key = unhexlify(key_hex)
iv = unhexlify(iv_hex)


def decrypt_password(encrypted_password):
    cipher = Cipher(algorithms.AES(key), modes.CBC(iv), backend=default_backend())
    decryptor = cipher.decryptor()
    unpadder = padding.PKCS7(algorithms.AES.block_size).unpadder()
    decrypted_password = decryptor.update(b64decode(encrypted_password)) + decryptor.finalize()
    unpadded_password = unpadder.update(decrypted_password) + unpadder.finalize()
    return unpadded_password.decode("utf-8")
