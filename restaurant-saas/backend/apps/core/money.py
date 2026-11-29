from decimal import ROUND_HALF_UP, Decimal

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")


def quantize_money(value: Decimal | str | int | float) -> Decimal:
    """Convert numeric input to Decimal rounded to 2 decimal places."""
    if isinstance(value, Decimal):
        dec = value
    else:
        dec = Decimal(str(value))
    return dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
