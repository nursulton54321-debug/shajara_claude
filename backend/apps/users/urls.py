from django.urls import path
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenRefreshView
from . import views


class SafeTokenRefreshView(TokenRefreshView):
    """O'chirilgan foydalanuvchi tokeni yangilanganda 500 emas, 401 qaytaradi."""
    def post(self, request, *args, **kwargs):
        try:
            return super().post(request, *args, **kwargs)
        except get_user_model().DoesNotExist:
            return Response({'detail': 'Foydalanuvchi topilmadi', 'code': 'user_not_found'},
                            status=status.HTTP_401_UNAUTHORIZED)


urlpatterns = [
    path('register/', views.RegisterView.as_view()),
    path('hisob-savoli/', views.HisobSavoliView.as_view()),
    path('telegram/', views.TelegramUlashView.as_view()),
    path('mehmon/', views.MehmonTokenView.as_view()),
    path('login/', views.LoginView.as_view()),
    path('refresh/', SafeTokenRefreshView.as_view()),
    path('me/', views.MeView.as_view()),
    path('me/update/', views.MeUpdateView.as_view()),
    path('me/change-password/', views.ChangePasswordView.as_view()),
    path('users/', views.UserListView.as_view()),
    path('users/yangi/', views.YangiAzolarView.as_view()),
    path('users/<int:pk>/', views.UserDetailView.as_view()),
    path('users/<int:pk>/shaxs/', views.ShaxsSorovView.as_view()),
    path('users/<int:pk>/kabinet/', views.KabinetView.as_view()),
    path('users/<int:pk>/kabinet/shaxs/', views.KabinetShaxsView.as_view()),
    path('users/<int:pk>/kabinet/telegram/', views.KabinetTelegramView.as_view()),
    path('roles/', views.UserRolesView.as_view()),
    # 4.1 Invite register
    path('invite-register/', views.InviteRegisterView.as_view()),
    # Site PIN
    path('verify-pin/', views.VerifyPinView.as_view()),
    path('site-settings/', views.SiteSettingView.as_view()),
    # Telegram OTP
    path('send-otp/', views.SendOTPView.as_view()),
    path('verify-otp/', views.VerifyOTPView.as_view()),
]
