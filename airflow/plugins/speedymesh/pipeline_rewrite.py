import os
import re
from urllib.parse import unquote
import xml.etree.ElementTree as ET

from speedymesh.external_files import external_files_prefix

# Hop resolves these at run time; they are not Python placeholders.
PARQUET_OUTPUT_TARGET = "minio://data-products/${user_id}/${dag_display_name}/${dag_id}"

EXTERNAL_FILES_ROOT = "/files/external_files"

# Matches Hop's ${PROJECT_HOME}/external_files/ placeholder tolerant of stray
# slash/dot noise between the two tokens (e.g. "${PROJECT_HOME}//external_files/",
# "${PROJECT_HOME}/./external_files/") - that noise is exactly what let the old
# exact-string prefix check be spelled around.
_PLACEHOLDER_EXTERNAL_FILES = re.compile(r"\$\{PROJECT_HOME\}[/.]*external_files/")

# Any XML text-node token, bounded by XML delimiters/whitespace rather than by
# field name, so references stashed outside <file><name> (e.g. TextFileInput's
# <header><name>) aren't missed. Tokens are filtered on their decoded form, so
# a percent-encoded spelling such as /files/%65xternal_files/... is scanned too.
_XML_TEXT_TOKEN = re.compile(r"[^<>\s]+")

_URI_SCHEME = re.compile(r"^([A-Za-z][A-Za-z0-9+.\-]*):")


class UnsafeExternalFilePath(ValueError):
    """A pipeline referenced an external-files path outside the caller's own directory."""


def _user_root(user_id) -> str:
    return os.path.normpath(f"/files/{external_files_prefix(user_id)}")


def _is_external_files_reference(resolved: str) -> bool:
    return resolved == EXTERNAL_FILES_ROOT or resolved.startswith(
        EXTERNAL_FILES_ROOT + os.sep
    )


def _assert_confined(resolved: str, text: str, user_id) -> None:
    user_root = _user_root(user_id)
    if resolved != user_root and not resolved.startswith(user_root + os.sep):
        raise UnsafeExternalFilePath(
            f"external-files reference {text!r} resolves outside {user_root}"
        )


def _resolve_placeholder_reference(text: str, user_id):
    """
        Hop's own ${PROJECT_HOME}/external_files/... placeholder carries no
        per-user directory - Hop doesn't know about our scoping. Insert the
        caller's own directory in place of the placeholder, then canonicalize
        the whole result lexically (os.path.normpath - never touches the
        filesystem, since the tree isn't necessarily mounted at the same path
        this runs from, e.g. Airflow mounts it at /hop, not /files) so a '..'
        or extra separator in the tail can't be spelled past confinement.
        Returns None if the text has no such placeholder to resolve.
    """
    match = _PLACEHOLDER_EXTERNAL_FILES.search(text)
    if match is None:
        return None
    _refuse_encoded_or_backslash(text)
    user_dir = _user_root(user_id) + "/"
    spliced = text[: match.start()] + user_dir + text[match.end() :]
    return os.path.normpath(_strip_uri_scheme(spliced))


def _decoded(text: str) -> str:
    """
        The text as Commons VFS could read it: %xx decoded (until nothing
        changes, so a double-encoded %2565 is not a way around the check) and
        backslashes turned into slashes.
    """
    for _ in range(10):
        decoded = unquote(text)
        if decoded == text:
            break
        text = decoded
    return text.replace("\\", "/")


def _names_external_files_directory(path: str) -> bool:
    return "external_files" in _decoded(path).split("/")


def _refuse_encoded_or_backslash(text: str) -> None:
    """
        Commons VFS decodes %xx and turns a backslash into a slash before it
        resolves "..", but os.path.normpath treats both as ordinary
        characters, so /files/external_files/me/..%2F..%2Fvictim/x looks like
        it stays inside the caller's directory. Refuse any external-files
        reference that carries either, rather than guess how Hop decodes it.
    """
    if "%" not in text and "\\" not in text:
        return
    if _names_external_files_directory(text):
        raise UnsafeExternalFilePath(
            f"external-files reference {text!r} uses an encoded or backslash character"
        )


_URI_SLASH_PREFIX = re.compile(r"^(?:[A-Za-z][A-Za-z0-9+.\-]*:)?(/*)")


def _strip_uri_scheme(text: str) -> str:
    """
        Reduce file:/x, file:///x, minio://x and //x to the plain path /x, the
        way a path check can read it. os.path.normpath keeps the scheme, so a
        reference spelled this way would otherwise never look like an
        external-files path and would skip the confinement check. Text that
        has no slash after its scheme (or no scheme) is returned unchanged.
    """
    match = _URI_SLASH_PREFIX.match(text)
    if not match.group(1):
        return text
    return "/" + text[match.end() :]


def _resolve_absolute_reference(text: str):
    """
        Canonicalize a reference that isn't going through the ${PROJECT_HOME}
        placeholder (already absolute, or otherwise pre-formed). Purely
        lexical, same reasoning as above. Returns None if it isn't an
        external-files reference at all.

        An absolute path that has external_files as a directory but climbs out
        of the root (/files/external_files/a/../../victim/x resolves to
        /files/victim/x) is still an external-files reference; it is returned
        as resolved so the confinement check refuses it, instead of being let
        through. Text that merely contains the word (external_files_count,
        /files/data/external_files_backup/x) is not one and is left alone.
    """
    _refuse_encoded_or_backslash(text)
    path = _strip_uri_scheme(text)
    if (
        not path.startswith("/")
        and ":" in path.split("/", 1)[0]
        and "external_files" in path.split("/")
    ):
        # A layered URI such as zip:file:///... or gz:file:///...: one strip
        # leaves a scheme behind. Hop opens these, so fail closed.
        raise UnsafeExternalFilePath(
            f"external-files reference {text!r} uses a layered URI scheme"
        )
    scheme = _URI_SCHEME.match(text)
    if (
        scheme
        and scheme.group(1).lower() != "file"
        and _names_external_files_directory(path)
    ):
        # zip:///..., minio://..., C:/...: stripping the scheme would turn the
        # reference into a different local path instead of what Hop opens, so
        # refuse it even when it points at the caller's own directory.
        raise UnsafeExternalFilePath(
            f"external-files reference {text!r} uses a URI scheme other than file:"
        )
    resolved = os.path.normpath(path)
    if _is_external_files_reference(resolved):
        return resolved
    if path.startswith("/") and "external_files" in path.split("/"):
        return resolved
    return None


def update_parquet_filename_in_content(xml_content: str, new_filename: str) -> str:
    """
        Point every ParquetFileOutput transform at new_filename
    """
    root = ET.fromstring(xml_content)

    for transform in root.findall("transform"):
        transform_type = transform.find("type")
        if transform_type is not None and transform_type.text == "ParquetFileOutput":
            filename_base = transform.find("filename_base")
            if filename_base is not None:
                filename_base.text = new_filename

    return ET.tostring(root, encoding="unicode")


def _confine_external_file_references(root: ET.Element, user_id: str) -> None:
    for transform in root.findall("transform"):
        file_el = transform.find("file")
        if file_el is None:
            continue
        for name_el in file_el.findall("name"):
            text = name_el.text
            if text is None:
                continue
            resolved = _resolve_placeholder_reference(text, user_id)
            if resolved is None:
                resolved = _resolve_absolute_reference(text)
            if resolved is None:
                continue
            _assert_confined(resolved, text, user_id)
            name_el.text = resolved


def _assert_no_unscoped_external_files(content: str, user_id) -> None:
    """
        Defense in depth: catches external-files references left outside
        <file><name> (e.g. TextFileInput's <header><name>), which the
        structural walk above never visits. By the time this runs,
        ${PROJECT_HOME} has already been expanded document-wide, so any
        remaining reference here is treated as already-absolute - never
        implicitly scoped to the caller.
    """
    for match in _XML_TEXT_TOKEN.finditer(content):
        candidate = match.group()
        if "external_files" not in _decoded(candidate):
            continue
        resolved = _resolve_absolute_reference(candidate)
        if resolved is None:
            continue
        _assert_confined(resolved, candidate, user_id)


# Hop expands these inside a path before it opens it, so no check of the text can see what
# they become: "$[65]xternal_files" opens external_files (a hex escape), "%%VAR%%" and "#{VAR}"
# are variables, "?{FIELD}" substitutes a value from a row (StringUtil.FIELD_OPEN), and a
# leading "~" is a home directory (SPEED-1009, SPEED-2176). No template uses them. "${...}" is
# the only open marker of Hop's StringUtil that is not on the list: templates rely on it, and
# what it expands to is only known when Hop runs, which needs run-time isolation, not a text
# check.
_HOP_EXPANDING_MARKERS = ("$[", "%%", "#{", "?{")


def _refuse_hop_expanding_syntax(content: str) -> None:
    """
        Fail closed on any text token that carries a syntax Hop expands inside a path. It looks
        at every token, not only file names: a path can be spelled entirely in escapes
        ("/files/$[2f]external_files$[2f]victim/x"), so it need not contain a literal
        external_files or a slash. Tokens are read on their decoded form, so "%24%5B65%5D"
        counts as "$[65]". The cost is that a user's own text with one of these (SQL with
        "%%", a description starting with "~") is refused too, with this error.
    """
    for match in _XML_TEXT_TOKEN.finditer(content):
        token = match.group()
        decoded = _decoded(token)
        if decoded.startswith("~") or any(marker in decoded for marker in _HOP_EXPANDING_MARKERS):
            raise UnsafeExternalFilePath(
                f"pipeline text {token!r} uses a syntax Hop expands inside a path "
                "($[..], %%..%%, #{..}, ?{..} or a leading ~)"
            )


def rewrite_pipeline_content(content: str, user_id) -> str:
    """
        Rewrite a downloaded .hpl's placeholders for the shared Hop server
    """
    root = ET.fromstring(content)
    # Read the parsed document, not the raw text, so an XML character reference
    # (&#36;[65]) is looked at as the "$[65]" it is.
    _refuse_hop_expanding_syntax(ET.tostring(root, encoding="unicode"))
    _confine_external_file_references(root, user_id)
    updated = ET.tostring(root, encoding="unicode")
    updated = updated.replace("${PROJECT_HOME}", "/files/")

    _assert_no_unscoped_external_files(updated, user_id)

    return update_parquet_filename_in_content(updated, PARQUET_OUTPUT_TARGET)
