from rest_framework.permissions import BasePermission

from .models import User


class HasRole(BasePermission):
    """Permite el acceso solo a usuarios autenticados con alguno de `allowed_roles`."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.role in self.allowed_roles)


class IsAdminRole(HasRole):
    allowed_roles = (User.Role.ADMIN,)


class IsTeacher(HasRole):
    allowed_roles = (User.Role.TEACHER,)


class IsStudent(HasRole):
    allowed_roles = (User.Role.STUDENT,)


class IsTeacherOrAdmin(HasRole):
    allowed_roles = (User.Role.TEACHER, User.Role.ADMIN)
