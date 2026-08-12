from django.core.mail import send_mail

from core.settings import EMAIL_HOST_USER
from mailer.templates.reset_password import resetTemplateView


def SendMail(subject: str, user: dict, redirectUri: str):
    message = ""
    email = user.get("email")
    if not email:
        return
    recipient_list = [email]
    first_name = user.get("firstName", "User")
    send_mail(
        subject=subject,
        message=message,
        from_email=EMAIL_HOST_USER,
        recipient_list=recipient_list,
        fail_silently=True,
        html_message=resetTemplateView(first_name, redirectUri),
    )
