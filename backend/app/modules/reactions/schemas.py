from app.api.schemas import In


class ReactionForSale(In):
    kind: str
    price: int
    owned: bool
