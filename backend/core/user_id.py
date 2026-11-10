from contextvars import ContextVar
from typing import Union

_user_name: ContextVar[Union[str, None]] = ContextVar("user_name", default=None)
_user_id: ContextVar[Union[str, None]] = ContextVar("user_id", default=None)


class UserIdMiddleware:
    """Saves the ID (username) of the user making the request for easy retrieval
    through `get_current_user`
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Every request starts without an identity and leaves none behind.
        name_token = _user_name.set(None)
        id_token = _user_id.set(None)
        try:
            return self.get_response(request)
        finally:
            _user_name.reset(name_token)
            _user_id.reset(id_token)

    def process_view(self, request, view_func, view_args, view_kwargs):
        userinfo = getattr(request, "userinfo", None) or {}
        _user_name.set(userinfo.get("preferred_username"))
        _user_id.set(userinfo.get("sub"))


def get_current_user_id() -> Union[str, None]:
    return _user_id.get()


def get_current_user_name() -> Union[str, None]:
    return _user_name.get()
