import re
import unicodedata
from difflib import SequenceMatcher

from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.keycloak_auth import get_current_user

# Each role has its own guided tour, and a person is only ever answered with
# steps of their own tour (see TOUR_STEPS_BY_ROLE below). Every list mirrors
# the real steps of that role's tour (the steps in
# frontend/src/common/components/tour/superAdminTour.ts and orgAdminTour.ts,
# text from en.json's superAdminTour.* and orgAdminTour.* keys). Kept here
# rather than accepted from the request body, so a client cannot choose which
# step a question leads to. These lists change rarely: keep them in sync by
# hand when a tour's steps change (the frontend has a table of the same step
# titles per tour, and a test that checks they match these lists). `keywords`
# are natural English phrasings a person might type and `keywords_fr` the
# French ones, used by the local fuzzy matcher (see _fuzzy_match below), the
# only way a question is answered. The matcher only picks the step: the
# sentence shown to the person is built on the frontend from the translation
# keys, so it follows the interface language. The title of a step is only used
# for matching, so two steps never share one: the same title would tie.
SUPER_ADMIN_TOUR_STEPS = [
    {
        "group": "dashboard",
        "step_index": 0,
        "title": "Track your platform at a glance",
        "content": "These cards show your total organizations, organization admins, pending invitations, and active users.",
        "keywords": ["kpis", "platform overview", "dashboard stats", "at a glance"],
    },
    {
        "group": "dashboard",
        "step_index": 1,
        "title": "See growth over time",
        "content": "This chart tracks how organizations and users have grown month over month.",
        "keywords": ["growth chart", "growth over time", "user growth", "organization growth", "trends"],
    },
    {
        "group": "dashboard",
        "step_index": 2,
        "title": "Keep an eye on recent activity",
        "content": "This feed shows the latest actions across the platform.",
        "keywords": ["recent activity", "activity feed", "what happened", "latest actions"],
    },
    {
        "group": "dashboard",
        "step_index": 3,
        "title": "Manage user accounts",
        "content": "Manage every user across all organizations from here — invite, enable, disable, or remove accounts.",
        "keywords": ["manage users", "manage accounts", "go to accounts", "where are the accounts"],
    },
    {
        "group": "accounts",
        "step_index": 0,
        "title": "Invite a new user",
        "content": "This is where you'd invite someone by email.",
        # Steps tagged with a `task` support the guided-wizard flow: the
        # frontend collects the fields conversationally, then prefills the
        # real invite form instead of just spotlighting it. Untagged steps
        # keep the plain visual tour behavior.
        "task": "invite_user",
        "keywords": [
            "invite a user",
            "invite someone",
            "add a user",
            "add a new user",
            "how do i invite a user",
            "how to invite",
        ],
    },
    {
        "group": "accounts",
        "step_index": 1,
        "title": "Enter their email",
        "content": "Type the person's email address here. They'll receive an invitation link to join.",
        "keywords": ["invite email", "enter email", "email address for invite"],
    },
    {
        "group": "accounts",
        "step_index": 2,
        "title": "Assign an organization",
        "content": "Every invite sent here becomes an organization admin — pick an organization without an admin yet, or create a new one for them.",
        "keywords": ["assign organization", "which organization", "org admin invite", "pick an organization"],
    },
    {
        "group": "accounts",
        "step_index": 3,
        "title": "Add a personal note (optional)",
        "content": "Anything typed here is included in the invitation email.",
        "keywords": ["personal message", "invitation message", "custom note", "welcome message"],
    },
    {
        "group": "accounts",
        "step_index": 4,
        "title": "Choose the invitation language",
        "content": "Pick English or French for the invitation email and the account's initial language.",
        "keywords": ["invitation language", "english or french", "language of invite"],
    },
    {
        "group": "accounts",
        "step_index": 5,
        "title": "Send the invitation",
        "content": "Sends the invitation. They'll show up under Pending Invitations until they accept.",
        "keywords": ["send invite", "send invitation", "submit invite"],
    },
    {
        "group": "accounts",
        "step_index": 6,
        "title": "Browse all accounts",
        "content": "Every user account across every organization is listed here, with role and status.",
        "keywords": ["all accounts", "list of users", "browse users", "see all users"],
    },
    {
        "group": "accounts",
        "step_index": 7,
        "title": "Filter the list",
        "content": "Narrow the account list down to active or inactive accounts.",
        "keywords": ["filter accounts", "filter users", "active inactive filter"],
    },
    {
        "group": "accounts",
        "step_index": 8,
        "title": "Track pending invitations",
        "content": "Invitations sent but not yet accepted live in this tab, so you can follow up.",
        "keywords": ["pending invitations", "invitations not accepted", "track invites"],
    },
    {
        "group": "accounts",
        "step_index": 9,
        "title": "Manage an invitation",
        "content": "Resend an invitation that's about to expire, or cancel one that's no longer needed.",
        "keywords": ["resend invitation", "cancel invitation", "expiring invite"],
    },
    {
        "group": "accounts",
        "step_index": 10,
        "title": "Manage organizations",
        "content": "Create and manage organizations here, and assign each one an admin.",
        "keywords": ["go to organizations", "manage organizations", "where are organizations"],
    },
    {
        "group": "organizations",
        "step_index": 0,
        "title": "Create a new organization",
        "content": "This is where you'd set up a new organization.",
        "task": "create_organization",
        "keywords": [
            "create organization",
            "add organization",
            "new organization",
            "how do i create an organization",
            "how to create an org",
        ],
    },
    {
        "group": "organizations",
        "step_index": 1,
        "title": "Name the organization",
        "content": "Give the organization a name here.",
        "keywords": ["organization name", "name the org"],
    },
    {
        "group": "organizations",
        "step_index": 2,
        "title": "Assign its admin",
        "content": "Select an existing user to promote to admin, or invite a brand new one by email.",
        "keywords": ["organization admin", "assign admin", "promote to admin"],
    },
    {
        "group": "organizations",
        "step_index": 3,
        "title": "Create it",
        "content": "Creates the organization once the name looks right.",
        "keywords": ["submit organization", "finish creating organization"],
    },
    {
        "group": "organizations",
        "step_index": 4,
        "title": "Browse all organizations",
        "content": "Every organization on the platform is listed here, with status and number of teams.",
        "keywords": ["all organizations", "list of organizations", "browse organizations"],
    },
    {
        "group": "organizations",
        "step_index": 5,
        "title": "Filter the list",
        "content": "Narrow the organization list down by status or by how many teams it has.",
        "keywords": ["filter organizations", "filter orgs by status"],
    },
    {
        "group": "organizations",
        "step_index": 6,
        "title": "See your organizations on a map",
        "content": "A live network view of every organization and the data-sharing agreements between them.",
        "keywords": ["organization map", "network view", "data sharing agreements", "organizations on a map"],
    },
    {
        "group": "organizations",
        "step_index": 7,
        "title": "Pan and zoom around",
        "content": "Drag to pan, use +/- to zoom, and the square button re-fits everything on screen.",
        "keywords": ["zoom the map", "pan the map", "map controls"],
    },
    {
        "group": "organizations",
        "step_index": 8,
        "title": "Read the overview and legend",
        "content": "The panel on the right totals your organizations and agreements, and the legend explains the lines on the map.",
        "keywords": [
            "legend",
            "map legend",
            "read the legend",
            "what does the legend mean",
            "solid line",
            "dashed line",
            "overview panel",
        ],
    },
]

# French phrasings for the same steps, by (group, step_index). Accents are
# ignored when matching, so they are written without them here.
_KEYWORDS_FR = {
    ("dashboard", 0): [
        "indicateurs de la plateforme",
        "vue d'ensemble de la plateforme",
        "statistiques du tableau de bord",
        "en un coup d'oeil",
    ],
    ("dashboard", 1): [
        "graphique de croissance",
        "croissance dans le temps",
        "croissance des utilisateurs",
        "croissance des organisations",
        "tendances",
    ],
    ("dashboard", 2): ["activite recente", "fil d'activite", "que s'est-il passe", "dernieres actions"],
    ("dashboard", 3): ["gerer les utilisateurs", "gerer les comptes", "aller aux comptes", "ou sont les comptes"],
    ("accounts", 0): [
        "inviter un utilisateur",
        "inviter quelqu'un",
        "ajouter un utilisateur",
        "ajouter un nouvel utilisateur",
        "comment inviter un utilisateur",
        "comment inviter",
    ],
    ("accounts", 1): ["email de l'invitation", "saisir l'email", "adresse email pour l'invitation"],
    ("accounts", 2): [
        "attribuer une organisation",
        "quelle organisation",
        "choisir une organisation",
        "administrateur de l'organisation invitation",
    ],
    ("accounts", 3): ["message personnel", "message d'invitation", "note personnalisee", "message de bienvenue"],
    ("accounts", 4): ["langue de l'invitation", "anglais ou francais", "langue du message d'invitation"],
    ("accounts", 5): ["envoyer l'invitation", "envoyer une invitation", "valider l'invitation"],
    ("accounts", 6): [
        "tous les comptes",
        "liste des utilisateurs",
        "parcourir les utilisateurs",
        "voir tous les utilisateurs",
    ],
    ("accounts", 7): ["filtrer les comptes", "filtrer les utilisateurs", "filtre actif inactif"],
    ("accounts", 8): ["invitations en attente", "invitations non acceptees", "suivre les invitations"],
    ("accounts", 9): ["renvoyer une invitation", "annuler une invitation", "invitation qui expire"],
    ("accounts", 10): ["aller aux organisations", "gerer les organisations", "ou sont les organisations"],
    ("organizations", 0): [
        "creer une organisation",
        "ajouter une organisation",
        "nouvelle organisation",
        "comment creer une organisation",
    ],
    ("organizations", 1): ["nom de l'organisation", "nommer l'organisation"],
    ("organizations", 2): [
        "administrateur de l'organisation",
        "attribuer un administrateur",
        "promouvoir administrateur",
    ],
    ("organizations", 3): ["valider l'organisation", "terminer la creation de l'organisation"],
    ("organizations", 4): ["toutes les organisations", "liste des organisations", "parcourir les organisations"],
    ("organizations", 5): ["filtrer les organisations", "filtrer les organisations par statut"],
    ("organizations", 6): [
        "carte des organisations",
        "vue reseau",
        "accords de partage de donnees",
        "organisations sur une carte",
    ],
    ("organizations", 7): ["zoomer sur la carte", "deplacer la carte", "commandes de la carte"],
    ("organizations", 8): [
        "que signifie la legende",
        "signification de la legende",
        "legende de la carte",
        "lire la legende",
        "ligne continue",
        "ligne en pointille",
        "panneau de synthese",
    ],
}
for _step in SUPER_ADMIN_TOUR_STEPS:
    _step["keywords_fr"] = _KEYWORDS_FR.get((_step["group"], _step["step_index"]), [])

# The organization admin's tour: dashboard, accounts and teams. They invite
# team admins (to a team, not to an organization) and set up teams.
ORG_ADMIN_TOUR_STEPS = [
    {
        "group": "dashboard",
        "step_index": 0,
        "title": "Your organization at a glance",
        "content": "These cards show your teams, active members, pending invitations and appointed team admins.",
        "keywords": ["kpis", "organization overview", "dashboard stats", "at a glance", "my organization numbers"],
    },
    {
        "group": "dashboard",
        "step_index": 1,
        "title": "Track growth over time",
        "content": "This chart follows your teams, members and pending invitations month by month.",
        "keywords": ["growth chart", "growth over time", "member growth", "team growth", "trends"],
    },
    {
        "group": "dashboard",
        "step_index": 2,
        "title": "Keep an eye on recent activity",
        "content": "This feed shows the latest actions in your organization.",
        "keywords": ["recent activity", "activity feed", "what happened", "latest actions"],
    },
    {
        "group": "dashboard",
        "step_index": 3,
        "title": "Manage the people in your organization",
        "content": "Invite team admins and follow your invitations from the Accounts page.",
        "keywords": ["manage people", "manage users", "go to accounts", "where are the accounts"],
    },
    {
        "group": "accounts",
        "step_index": 0,
        "title": "Invite a team admin",
        "content": "This is where you'd invite someone by email to lead one of your teams.",
        "task": "invite_user",
        "keywords": [
            "invite a team admin",
            "invite someone",
            "add a team admin",
            "invite a user",
            "add a user",
            "how do i invite",
            "how to invite",
        ],
    },
    {
        "group": "accounts",
        "step_index": 1,
        "title": "Enter their email",
        "content": "Type the person's email address here. They'll receive an invitation link to join.",
        "keywords": ["invite email", "enter email", "email address for invite"],
    },
    {
        "group": "accounts",
        "step_index": 2,
        "title": "Add a personal note (optional)",
        "content": "Anything typed here is included in the invitation email.",
        "keywords": ["personal message", "invitation message", "custom note", "welcome message"],
    },
    {
        "group": "accounts",
        "step_index": 3,
        "title": "Choose the invitation language",
        "content": "Pick English or French for the invitation email and the account's initial language.",
        "keywords": ["invitation language", "english or french", "language of invite"],
    },
    {
        "group": "accounts",
        "step_index": 4,
        "title": "Choose their team (optional)",
        "content": "Pick a team without an admin yet, or create a new one for them.",
        "keywords": [
            "choose a team for the invite",
            "team for the invited admin",
            "which team for the invitation",
            "assign a team to the invitation",
        ],
    },
    {
        "group": "accounts",
        "step_index": 5,
        "title": "Send the invitation",
        "content": "Sends the invitation. They'll show up under Pending Invitations until they accept.",
        "keywords": ["send invite", "send invitation", "submit invite"],
    },
    {
        "group": "accounts",
        "step_index": 6,
        "title": "Browse your team admins",
        "content": "Every team admin of your organization is listed here, with their team and status.",
        "keywords": ["all team admins", "list of team admins", "browse users", "see all users", "list of users"],
    },
    {
        "group": "accounts",
        "step_index": 7,
        "title": "Filter the accounts list",
        "content": "Narrow the account list down to active or inactive accounts.",
        "keywords": ["filter accounts", "filter users", "active inactive filter"],
    },
    {
        "group": "accounts",
        "step_index": 8,
        "title": "Track pending invitations",
        "content": "Invitations sent but not yet accepted live in this tab, so you can follow up.",
        "keywords": ["pending invitations", "invitations not accepted", "track invites"],
    },
    {
        "group": "accounts",
        "step_index": 9,
        "title": "Manage an invitation",
        "content": "Resend an invitation that's about to expire, or cancel one that's no longer needed.",
        "keywords": ["resend invitation", "cancel invitation", "expiring invite"],
    },
    {
        "group": "accounts",
        "step_index": 10,
        "title": "Manage your teams",
        "content": "Create teams and choose who leads them from the Teams page.",
        "keywords": ["go to teams", "manage teams", "where are the teams"],
    },
    {
        "group": "teams",
        "step_index": 0,
        "title": "Create a new team",
        "content": "This is where you'd set up a new team in your organization.",
        "task": "create_team",
        "keywords": [
            "create a team",
            "add a team",
            "new team",
            "how do i create a team",
            "how to create a team",
            "set up a team",
        ],
    },
    {
        "group": "teams",
        "step_index": 1,
        "title": "Name the team",
        "content": "Give the team a name of at least 3 characters.",
        "keywords": ["team name", "name the team"],
    },
    {
        "group": "teams",
        "step_index": 2,
        "title": "Choose its admin",
        "content": "Select an existing user who has no team yet, or invite a new one by email.",
        "keywords": ["assign a team admin", "who leads the team", "choose the team admin", "promote team admin"],
    },
    {
        "group": "teams",
        "step_index": 3,
        "title": "Finish creating the team",
        "content": "Once the name and the admin look right, this creates the team.",
        "keywords": ["submit the team", "confirm team creation", "save the team"],
    },
    {
        "group": "teams",
        "step_index": 4,
        "title": "Browse your teams",
        "content": "Every team of your organization is listed here, with its status, its admin and its members.",
        "keywords": ["all teams", "list of teams", "browse teams", "see all teams"],
    },
    {
        "group": "teams",
        "step_index": 5,
        "title": "Filter the teams list",
        "content": "Narrow the team list down by status or by how many members a team has.",
        "keywords": ["filter teams", "filter teams by status", "filter teams by members"],
    },
]

_ORG_ADMIN_KEYWORDS_FR = {
    ("dashboard", 0): [
        "vue d'ensemble de l'organisation",
        "statistiques du tableau de bord",
        "en un coup d'oeil",
        "chiffres de mon organisation",
    ],
    ("dashboard", 1): ["graphique de croissance", "croissance dans le temps", "croissance des membres", "tendances"],
    ("dashboard", 2): ["activite recente", "flux d'activite", "que s'est-il passe", "dernieres actions"],
    ("dashboard", 3): ["gerer les personnes", "gerer les utilisateurs", "aller aux comptes", "ou sont les comptes"],
    ("accounts", 0): [
        "inviter un administrateur d'equipe",
        "inviter quelqu'un",
        "ajouter un administrateur d'equipe",
        "inviter un utilisateur",
        "comment inviter",
    ],
    ("accounts", 1): ["e-mail de l'invitation", "saisir l'e-mail", "adresse e-mail de l'invite"],
    ("accounts", 2): ["message personnel", "message d'invitation", "note personnalisee", "message de bienvenue"],
    ("accounts", 3): ["langue de l'invitation", "anglais ou francais", "langue du message d'invitation"],
    ("accounts", 4): [
        "choisir une equipe pour l'invitation",
        "equipe de l'administrateur invite",
        "quelle equipe pour l'invitation",
        "attribuer une equipe a l'invitation",
    ],
    ("accounts", 5): ["envoyer l'invitation", "envoyer une invitation", "valider l'invitation"],
    ("accounts", 6): [
        "tous les administrateurs d'equipe",
        "liste des administrateurs d'equipe",
        "parcourir les utilisateurs",
        "voir tous les utilisateurs",
    ],
    ("accounts", 7): ["filtrer les comptes", "filtrer les utilisateurs", "filtre actif inactif"],
    ("accounts", 8): ["invitations en attente", "invitations non acceptees", "suivre les invitations"],
    ("accounts", 9): ["renvoyer une invitation", "annuler une invitation", "invitation qui expire"],
    ("accounts", 10): ["aller aux equipes", "gerer les equipes", "ou sont les equipes"],
    ("teams", 0): [
        "creer une equipe",
        "ajouter une equipe",
        "nouvelle equipe",
        "comment creer une equipe",
        "mettre en place une equipe",
    ],
    ("teams", 1): ["nom de l'equipe", "nommer l'equipe"],
    ("teams", 2): [
        "attribuer un administrateur d'equipe",
        "qui dirige l'equipe",
        "choisir l'administrateur de l'equipe",
        "promouvoir administrateur d'equipe",
    ],
    ("teams", 3): ["valider l'equipe", "terminer la creation de l'equipe", "confirmer la creation de l'equipe"],
    ("teams", 4): ["toutes les equipes", "liste des equipes", "parcourir les equipes", "voir toutes les equipes"],
    ("teams", 5): ["filtrer les equipes", "filtrer les equipes par statut", "filtrer les equipes par membres"],
}
for _step in ORG_ADMIN_TOUR_STEPS:
    _step["keywords_fr"] = _ORG_ADMIN_KEYWORDS_FR.get((_step["group"], _step["step_index"]), [])

# The steps a role is answered with, by realm role. A role that is not here has
# no guided tour, and so no assistant. Listed most privileged first: someone who
# holds several of these roles gets the first one's tour, as on the screens.
TOUR_STEPS_BY_ROLE = {
    "super_admin": SUPER_ADMIN_TOUR_STEPS,
    "organization_admin": ORG_ADMIN_TOUR_STEPS,
}

MAX_QUESTION_LENGTH = 300


# --- Local fuzzy matcher (no external API, no cost) -----------------------
#
# Scores the question against each step's title and hand-written `keywords`
# by significant-word overlap, with a per-word fuzzy (typo-tolerant)
# comparison via difflib. Small, fixed step count (24 and 21) makes this reliable
# without needing a real NLP model. The question never leaves the platform:
# an outside model would have to go through AI Fabric, where its use is
# allowed, limited and audited, so none is called from here.

_WORD_RE = re.compile(r"[a-z0-9']+")
# French elision ("l'invitation", "d'un", "qu'est"): the article is not a word.
_ELISION_RE = re.compile(r"\b(?:l|d|j|n|s|c|m|t|qu)'")
_STOPWORDS = {
    "a",
    "an",
    "the",
    "to",
    "for",
    "of",
    "do",
    "does",
    "did",
    "i",
    "how",
    "can",
    "in",
    "on",
    "is",
    "are",
    "my",
    "me",
    "this",
    "that",
    "with",
    "and",
    "or",
    "it",
    "its",
    "there",
    "here",
    "what",
    "where",
    "so",
    # French filler words (the shorter ones are dropped by length already).
    "les",
    "une",
    "des",
    "pour",
    "comment",
    "mon",
    "mes",
    "est",
    "sont",
    "que",
    "qui",
    "dans",
    "sur",
    "aux",
    "cette",
    "ces",
    "elle",
    "vous",
    "nous",
    "avec",
    "peux",
    "puis",
}
FUZZY_WORD_MATCH_RATIO = 0.85
FUZZY_STEP_MATCH_THRESHOLD = 0.5


def _normalize(text):
    """Lower case, without accents, so "créer" and "creer" are the same word."""
    decomposed = unicodedata.normalize("NFKD", text.replace("\u2019", "'").lower())
    return _ELISION_RE.sub(" ", "".join(c for c in decomposed if not unicodedata.combining(c)))


def _significant_words(text):
    return [w for w in _WORD_RE.findall(_normalize(text)) if w not in _STOPWORDS and len(w) > 2]


def _phrase_score(question_words, phrase):
    phrase_words = _significant_words(phrase)
    if not phrase_words:
        return 0.0
    matched = sum(
        1
        for pw in phrase_words
        if any(SequenceMatcher(None, pw, qw).ratio() >= FUZZY_WORD_MATCH_RATIO for qw in question_words)
    )
    exact = sum(1 for pw in phrase_words if pw in question_words)
    ratio = matched / len(phrase_words)
    # A full match on a short phrase (e.g. a single word after stopwords) is
    # weak evidence next to a full match on a longer, more specific one — an
    # unweighted ratio ties them, and the earlier step in the list would win
    # by construction regardless of which is the better answer. Scale down
    # matches against 1-2 word phrases so longer, more specific phrases win.
    specificity = min(len(phrase_words), 3) / 3.0
    # Two phrases can still tie. The one that is more fully covered by the
    # question wins, and then the one whose words match exactly rather than
    # only closely ("renvoyer" and "envoyer" are close, not the same). These
    # nudges are far smaller than the match threshold, so they only break ties.
    return ratio * specificity + 0.01 * ratio + 0.001 * exact


def _fuzzy_match(question, steps):
    question_words = _significant_words(question)
    if not question_words:
        return None
    best_step = None
    best_score = 0.0
    for step in steps:
        for phrase in [step["title"], *step.get("keywords", []), *step.get("keywords_fr", [])]:
            score = _phrase_score(question_words, phrase)
            if score > best_score:
                best_score = score
                best_step = step
    if best_step is None or best_score < FUZZY_STEP_MATCH_THRESHOLD:
        return None
    return best_step


def tour_role(user):
    """The role whose guided tour this person has, or None for a role with no tour."""
    roles = (user or {}).get("roles", [])
    return next((role for role in TOUR_STEPS_BY_ROLE if role in roles), None)


class HasGuidedTour(permissions.BasePermission):
    """Only a role that has a guided tour can ask about it."""

    def has_permission(self, request, view):
        try:
            return tour_role(get_current_user(request)) is not None
        except Exception:
            return False


class TourAssistantAskView(APIView):
    # Reuses the dashboard's own scope rather than registering a new
    # Keycloak authorization resource: every role holds dashboard:read, so the
    # check that matters is HasGuidedTour, which is what limits this to the
    # roles that have a tour.
    keycloak_scopes = {"POST": "dashboard:read"}
    permission_classes = [HasGuidedTour]

    def post(self, request):
        question = (request.data or {}).get("question", "")
        if not isinstance(question, str) or not question.strip():
            return Response(
                {"detail": "question is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        question = question.strip()[:MAX_QUESTION_LENGTH]

        # Only the steps of the asker's own tour: never another role's.
        steps = TOUR_STEPS_BY_ROLE[tour_role(get_current_user(request))]
        step = _fuzzy_match(question, steps)
        if step is None:
            return Response(
                {
                    "matched": False,
                    "group": None,
                    "stepIndex": None,
                    "task": None,
                    "reply": "I couldn't find a tour step for that.",
                }
            )
        return Response(
            {
                "matched": True,
                "group": step["group"],
                "stepIndex": step["step_index"],
                "task": step.get("task"),
                "reply": "Here's how: {}.".format(step["title"]),
            }
        )
