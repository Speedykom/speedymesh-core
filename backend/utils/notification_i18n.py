"""Lets the screen write an in-app notification in the person's language.

The server cannot know which language a person chose in the app (their profile
language is a different setting), so it sends a label for the title, a label
for the message and the values to fill in. The screen turns them into text.
The English text that is stored with the notification stays as a fallback for
a screen that does not know the labels.

The labels are keys of the screen's translation files (`notifications.*`).
Every value must be JSON-serialisable: send dates as ISO strings and lists as
lists, never as objects.
"""


def notification_i18n(title_key, message_key, metadata=None, **params):
    """The metadata of a notification, with its title key, message key and values.

    `metadata` is what the notification already carried, for example where a
    click on it should lead. It is kept as it is.
    """
    merged = dict(metadata or {})
    merged["title_i18n_key"] = title_key
    merged["i18n_key"] = message_key
    merged["params"] = {name: value for name, value in params.items() if value is not None}
    return merged
