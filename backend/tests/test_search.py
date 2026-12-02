from app.search import fold, words


def test_fold_and_aliases():
    assert fold("Čizme Đon ŠAL") == "cizme djon sal"
    assert fold("патике") == "patike"
    assert words("najk čizma") == ["nike", "cizm"]
    assert words("dzordan") == ["jordan"]
    assert words("nju balans") == ["new", "balanc"]  # stem still matches "balance"
