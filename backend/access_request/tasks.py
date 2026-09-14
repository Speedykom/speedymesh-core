import logging
import threading

logger = logging.getLogger(__name__)


def _in_a_background_thread(work, name):
    """Run ``work`` off the request path.

    The backend runs no task queue, so a daemon thread is what "queued" means
    here - the same tool data_product/tasks.py already reaches for.

    Deliberately not wrapped in ``transaction.on_commit``: the settings set no
    ATOMIC_REQUESTS, so the access request row is committed by the time the
    notification is prepared, and on_commit would only add a database
    round-trip to a path that no longer needs one.
    """
    threading.Thread(target=work, daemon=True, name=name).start()


def trigger_access_request_email(send_email):
    """Notify the owner of a new access request after the response, not before.

    SPEED-985: this used to run inside the POST handler. The SMTP connection
    carried no timeout, so a slow or unreachable mail server held the worker -
    one measured create took 30s before the client gave up, and the handler ran
    on for about 46s - and with the worker held, requests with nothing to do
    with access requests queued behind it: a batch-dag-status call measured 36s
    against its usual 0.9s. The endpoint that looked slow was not the one at
    fault.

    The mail is a notification, not part of the result. The access request is
    already saved and the response says so whether or not the message lands,
    which is what the handler already assumed when it logged the failure and
    carried on.
    """

    def send():
        try:
            send_email()
        except Exception as error:
            logger.error("Failed to send an access request email error_type=%s", type(error).__name__)

    _in_a_background_thread(send, "access-request-email")


def trigger_decision_email(send_email, kind, request_id):
    """Same, for the decision and revocation mails on the update paths.

    These reach a mail server the same way and held a worker for the same
    reason. ``kind`` keeps the existing log lines ("decision email",
    "revocation email") recognisable now that they are written from a thread.
    """

    def send():
        try:
            send_email()
            logger.info("Sent the %s for request %s", kind, request_id)
        except Exception as error:
            logger.error(
                "Failed to send the %s for request %s error_type=%s",
                kind,
                request_id,
                type(error).__name__,
                extra={"request_id": request_id},
            )

    _in_a_background_thread(send, "access-request-decision-email")
