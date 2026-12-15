from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler


class AttemptNotAllowed(Exception):
    """El intento no puede realizar la acción pedida (HTTP 409).

    No es una APIException a propósito: DRF revierte la transacción de la petición cuando
    maneja una APIException, y aquí necesitamos conservar cambios hechos antes de rechazar
    (por ejemplo, marcar un intento como vencido).
    """

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def exception_handler(exc, context):
    if isinstance(exc, AttemptNotAllowed):
        return Response({"detail": exc.message, "code": exc.code}, status=409)
    return drf_exception_handler(exc, context)
