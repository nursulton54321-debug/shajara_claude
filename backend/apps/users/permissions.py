from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsAdmin(BasePermission):
    """Faqat to'liq huquqli admin (rol = admin yoki superuser)."""
    message = "Bu amal uchun admin huquqi kerak."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_admin)


class IsBoshAdmin(BasePermission):
    """Faqat bosh admin (superuser) — birovning kabinetiga kirish uchun."""
    message = "Bu amal faqat bosh adminga ruxsat etilgan."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_superuser)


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


class IsEditorOrAuthenticatedReadOnly(BasePermission):
    """
    O'qish — ro'yxatdan o'tgan a'zoga; yozish — admin yoki moderatorga.

    Nega kerak: shajara oilaning shaxsiy ma'lumoti, shuning uchun uni
    o'qish ham loginsiz bo'lmasligi kerak. Yozishni esa kirgan har bir
    odamga ochib bo'lmaydi — rol tizimi (`can_edit`) shu uchun bor edi,
    lekin shaxslar endpoint'ida tekshirilmasdi.
    """
    message = "Tahrirlash uchun moderator yoki admin huquqi kerak."

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return bool(request.user.can_edit)
