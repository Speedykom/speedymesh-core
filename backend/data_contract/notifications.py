"""The in-app notification sent when a data contract validation fails."""

from utils.notification_i18n import notification_i18n


def validation_failure_notification(data_product, data_product_id, checks_results, validated_at):
    """The English text and the labels and values of the validation failure notification.

    The text is the fallback. The screen writes the notification in the person's
    language from the labels and values: the product, the checks that failed with
    their reason, and when the validation ended.
    """
    reasons = [
        {"name": check["name"], "reason": check["reason"] or None}
        for check in checks_results
        if check["result"] == "failed"
    ]
    failure_message = (
        "\n".join(f"{reason['name']}: {reason['reason'] or 'No reason provided'}" for reason in reasons)
        if reasons
        else "Validation failed without specific reasons."
    )
    message = (
        f"DATA PRODUCT '{data_product.name}' (ID: {data_product_id}) failed validation.\n\n"
        f"❌ FAILURE REASONS: \n{failure_message}\n\n"
        f"🕒 VALIDATED ON:  {validated_at.strftime('%B %d, %Y at %H:%M UTC')}"
    )
    metadata = notification_i18n(
        "notifications.dataContract.validationFailureTitle",
        "notifications.dataContract.validationFailure",
        product=data_product.name,
        productId=str(data_product_id),
        reasons=reasons,
        validatedAt=validated_at.isoformat(),
    )

    return message, metadata
