import csv
import io

STATUS_LABELS = {
    "completed": "Completado",
    "in_progress": "En curso",
    "not_started": "Sin iniciar",
}
DELIMITERS = {"comma": ",", "semicolon": ";"}
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value):
    """Evita la inyección de fórmulas: Excel ejecuta celdas de texto que empiezan con = + - @."""
    text = "" if value is None else str(value)
    return f"'{text}" if text.startswith(_FORMULA_PREFIXES) else text


def _number(value):
    return "" if value is None else value


def render_csv(rows, delimiter):
    buffer = io.StringIO()
    csv.writer(buffer, delimiter=delimiter).writerows(rows)
    # BOM para que Excel reconozca UTF-8 (tildes y ñ).
    return "\ufeff" + buffer.getvalue()


def exam_report_rows(report):
    rows = [
        [
            "Apellido",
            "Nombre",
            "Email",
            "Estado",
            "Intentos",
            "Mejor puntaje",
            "Puntaje máximo",
            "Porcentaje",
        ]
    ]
    for item in report["students"]:
        student = item["student"]
        rows.append(
            [
                safe_cell(student["last_name"]),
                safe_cell(student["first_name"]),
                safe_cell(student["email"]),
                STATUS_LABELS[item["status"]],
                item["attempts_used"],
                _number(item["best_score"]),
                item["max_score"],
                _number(item["best_percentage"]),
            ]
        )
    return rows


def gradebook_rows(gradebook):
    header = ["Apellido", "Nombre", "Email"]
    header += [safe_cell(f"{exam['title']} (%)") for exam in gradebook["exams"]]
    header.append("Promedio (%)")
    rows = [header]
    for item in gradebook["students"]:
        student = item["student"]
        rows.append(
            [
                safe_cell(student["last_name"]),
                safe_cell(student["first_name"]),
                safe_cell(student["email"]),
                *[_number(result["best_percentage"]) for result in item["results"]],
                _number(item["average_percentage"]),
            ]
        )
    return rows
