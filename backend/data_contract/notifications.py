"""The in-app notification sent when a data contract validation fails."""

from data_contract.quality import compliance
from utils.notification_i18n import notification_i18n


def _score_line(score):
    """The English line saying how close the product is, worded like the Quality tab (SPEED-1883)."""
    if not score["ran_checks"]:
        return "No check could run, so there is no score"
    checks = "check" if score["ran_checks"] == 1 else "checks"
    line = f"{score['passed_checks']} of {score['ran_checks']} {checks} passed · {score['compliance_score']:g}%"
    if score["not_run_checks"]:
        line += f" · {score['not_run_checks']} could not run"
    return line


def validation_failure_notification(data_product, data_product_id, checks_results, validated_at):
    """The English text and the labels and values of the validation failure notification.

    The text is the fallback. The screen writes the notification in the person's
    language from the labels and values: the product, how many checks passed and
    could not run (SPEED-1883), the checks that failed with their reason, and when
    the validation ended.
    """
    reasons = [
        {"name": check["name"], "reason": check["reason"] or None}
        for check in checks_results
        if check["result"] == "failed"
    ]
    failed_checks = (
        "\n".join(f"- {reason['name']}: {reason['reason'] or 'No reason provided'}" for reason in reasons)
        if reasons
        else "Validation failed without specific reasons."
    )
    # The same count as the Quality tab: a check that could not run is not counted as failed.
    score = compliance(checks_results)
    # Plain sentences, the way people read a notification: no capitals, no icons, no ids.
    message = (
        f"The data product '{data_product.name}' failed its contract validation on "
        f"{validated_at.strftime('%d %b %Y, %H:%M UTC')}.\n\n"
        f"{_score_line(score)}\n\n"
        f"Failed checks:\n{failed_checks}"
    )
    metadata = notification_i18n(
        "notifications.dataContract.validationFailureTitle",
        "notifications.dataContract.validationFailureWithScore",
        product=data_product.name,
        productId=str(data_product_id),
        passed=score["passed_checks"],
        ran=score["ran_checks"],
        notRun=score["not_run_checks"],
        score=score["compliance_score"],
        reasons=reasons,
        validatedAt=validated_at.isoformat(),
    )

    return message, metadata
