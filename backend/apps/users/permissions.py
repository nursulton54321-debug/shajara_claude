from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAdmin(BasePermission):
    """Faqat to'liq huquqli admin (rol = admin yoki superuser)."""
    message = "Bu amal uchun admin huquqi kerak."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_admin)


class IsModeratorOrAdmin(BasePermission):
    """Shajara ma'lumotlarini tahrirlash huquqi: admin yoki moderator."""
    message = "Bu amal uchun moderator yoki admin huquqi kerak."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.can_edit)


class IsEditorOrReadOnly(BasePermission):
    """O'qish — hammaga; yozish — admin/moderatorga."""
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return bool(request.user.is_authenticated and request.user.can_edit)
