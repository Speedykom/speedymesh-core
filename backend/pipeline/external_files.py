def external_files_prefix(user_id) -> str:
    """directory relative to the shared pipelines root, holding user_id's uploads"""
    return f"external_files/{user_id}/"
