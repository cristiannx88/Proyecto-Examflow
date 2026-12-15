import pytest

from apps.exams.text import normalize_answer


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  Fotosíntesis  ", "fotosintesis"),
        ("FOTOSINTESIS", "fotosintesis"),
        ("la   fotosíntesis\tclorofílica", "la fotosintesis clorofilica"),
        ("Ñandú", "nandu"),
        ("", ""),
        ("   ", ""),
    ],
)
def test_normalize_answer(raw, expected):
    assert normalize_answer(raw) == expected


def test_equivalent_answers_normalize_equal():
    assert normalize_answer("Fotosíntesis") == normalize_answer(" fotosintesis ")
