"""Booking references: the short code printed on a ticket and inside its QR code.

A reference is 10 characters from an alphabet without look-alikes (no 0/O, 1/I/L), picked by
`secrets`, the random source meant for things that must not be guessed. That is 31 ** 10, about
800 million million possible codes, so trying codes one by one would never find a real one.
"""
import hmac
import secrets

ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
LENGTH = 10


def new_reference() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(LENGTH))


def clean_reference(text: str) -> str:
    """What a person typed, in the stored form: "ab3de-fgh7k" -> "AB3DEFGH7K"."""
    return "".join(ch for ch in text.upper() if ch.isalnum())


def same_name(typed: str, real: str) -> bool:
    """Names match ignoring case and spaces at the ends. compare_digest takes the same time
    whether the names differ early or late, so timing does not hint at the right name."""
    return hmac.compare_digest(typed.strip().casefold().encode(), real.strip().casefold().encode())
