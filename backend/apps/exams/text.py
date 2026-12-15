import unicodedata


def normalize_answer(value: str) -> str:
    """Normaliza un texto para compararlo: sin tildes, sin mayúsculas y con espacios únicos.

    "  Fotosíntesis  " y "fotosintesis" quedan iguales. Se usa para validar las respuestas
    aceptadas y, en la Fase 4, para calificar las respuestas cortas.
    """
    decomposed = unicodedata.normalize("NFKD", value)
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(without_accents.casefold().split())
