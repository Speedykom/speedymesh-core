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
# frontend/src/common/components/tour/superAdminTour.ts, orgAdminTour.ts and
# teamAdminTour.ts, text from en.json's superAdminTour.*, orgAdminTour.* and
# teamAdminTour.* keys). Kept here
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

# The team admin's tour (SPEED-2093): dashboard, accounts, pipelines, data
# contracts, data products and the catalogue. They invite members to their own
# team, and do the data work themselves. Dataspace is not part of
# it yet.
TEAM_ADMIN_TOUR_STEPS = [
    {
        "group": "dashboard",
        "step_index": 0,
        "title": "Your team at a glance",
        "content": "These cards count your team's pipelines, data products, data contracts and waiting access requests.",
        "keywords": [
            "team overview",
            "dashboard numbers",
            "team at a glance",
            "how many pipelines",
            "how many products",
        ],
    },
    {
        "group": "dashboard",
        "step_index": 1,
        "title": "How your team's work grows",
        "content": "This chart shows month by month how your pipelines, data products and data contracts add up.",
        "keywords": ["growth chart", "growth over time", "team growth", "monthly trends"],
    },
    {
        "group": "dashboard",
        "step_index": 2,
        "title": "What needs your attention",
        "content": "Failed pipelines this week, data products with errors, requests sent and received, and team members.",
        "keywords": ["needs attention", "failed pipelines", "products with errors", "quick stats", "pipeline failures"],
    },
    {
        "group": "dashboard",
        "step_index": 3,
        "title": "Requests for your team's data",
        "content": "When someone asks to use one of your team's data products, the request shows up here to review.",
        "keywords": [
            "review access request",
            "approve access request",
            "decline access request",
            "requests for our data",
            "incoming requests",
        ],
    },
    {
        "group": "dashboard",
        "step_index": 4,
        "title": "What happened lately",
        "content": "The latest changes in your team: new data products, updated data contracts, runs and access decisions.",
        "keywords": ["recent activity", "activity feed", "what happened lately", "latest changes"],
    },
    {
        "group": "dashboard",
        "step_index": 5,
        "title": "The people of your team",
        "content": "Next, how you invite people to your team and keep track of them.",
        "keywords": ["manage team members", "accounts page", "open the accounts page", "people of my team"],
    },
    {
        "group": "accounts",
        "step_index": 0,
        "title": "Invite someone to your team",
        "content": "This button opens the invitation form. The person joins your team once they accept.",
        "task": "invite_user",
        "keywords": [
            "invite team member",
            "invite someone",
            "add team member",
            "invite a user",
            "add a user",
            "new member",
        ],
    },
    {
        "group": "accounts",
        "step_index": 1,
        "title": "Enter their email",
        "content": "Type the person's email address. They receive a link to create their account.",
        "keywords": ["invite email", "enter email", "email address for invite"],
    },
    {
        "group": "accounts",
        "step_index": 2,
        "title": "Add a personal note (optional)",
        "content": "Anything written here goes into the invitation email, up to 300 characters.",
        "keywords": ["personal note", "invitation message", "welcome message", "custom message"],
    },
    {
        "group": "accounts",
        "step_index": 3,
        "title": "Pick the invitation's language",
        "content": "Choose English or French for the email and the new account.",
        "keywords": ["invitation language", "english or french", "language of the invite"],
    },
    {
        "group": "accounts",
        "step_index": 4,
        "title": "Send the invitation",
        "content": "This sends the invitation. It stays pending until it is accepted.",
        "keywords": ["send the invitation", "send invite", "submit invitation"],
    },
    {
        "group": "accounts",
        "step_index": 5,
        "title": "Your team's members",
        "content": "Everyone in your team, with their status. Switch an account off or on, or remove it.",
        "keywords": [
            "list of members",
            "see all members",
            "team members list",
            "deactivate account",
            "remove member",
            "disable user",
        ],
    },
    {
        "group": "accounts",
        "step_index": 6,
        "title": "Filter the list",
        "content": "Narrow the list to active or inactive accounts.",
        "keywords": ["filter accounts", "filter members", "active inactive accounts", "filter the accounts list"],
    },
    {
        "group": "accounts",
        "step_index": 7,
        "title": "Follow your invitations",
        "content": "Invitations that have not been accepted yet are kept on this tab.",
        "keywords": ["pending invitations", "track invitations", "invitations not accepted"],
    },
    {
        "group": "accounts",
        "step_index": 8,
        "title": "Manage an invitation",
        "content": "Send an invitation again before it expires, or cancel it.",
        "keywords": ["resend invitation", "cancel invitation", "invitation expired", "invitation expiring"],
    },
    {
        "group": "accounts",
        "step_index": 9,
        "title": "Bring data in",
        "content": "Your team's data comes in through pipelines.",
        "keywords": ["pipelines page", "open the pipelines page", "bring data in"],
    },
    {
        "group": "pipelines",
        "step_index": 0,
        "title": "Create a pipeline",
        "content": "Start a new pipeline and build it step by step in the pipeline editor.",
        "task": "create_pipeline",
        "keywords": ["create pipeline", "new pipeline", "build pipeline", "add pipeline", "how to make a pipeline"],
    },
    {
        "group": "pipelines",
        "step_index": 1,
        "title": "Pick where the data comes from",
        "content": "A pipeline starts from a template that matches the source of the data.",
        "keywords": ["pipeline template", "choose a template", "which template", "pipeline source type"],
    },
    {
        "group": "pipelines",
        "step_index": 2,
        "title": "Name your pipeline",
        "content": "Give the pipeline a name and a description, and fill in what the template needs.",
        "keywords": ["pipeline name", "name the pipeline", "pipeline description"],
    },
    {
        "group": "pipelines",
        "step_index": 3,
        "title": "Upload a pipeline",
        "content": "Already have a pipeline file? Upload it instead of building it again.",
        "keywords": ["upload pipeline", "import pipeline", "pipeline file", "hpl file"],
    },
    {
        "group": "pipelines",
        "step_index": 4,
        "title": "Filter your pipelines",
        "content": "Show only the valid pipelines, or only the ones that need fixing.",
        "keywords": ["filter pipelines", "valid pipelines", "invalid pipelines", "broken pipelines"],
    },
    {
        "group": "pipelines",
        "step_index": 5,
        "title": "Your pipelines",
        "content": "The pipelines you created are listed here. Open one to edit it, run it or follow its runs.",
        "keywords": ["list of pipelines", "see all pipelines", "run pipeline", "edit pipeline", "pipeline runs"],
    },
    {
        "group": "pipelines",
        "step_index": 6,
        "title": "Your data sources",
        "content": "The databases and files your pipelines read from, and whether their last test passed.",
        "keywords": ["data sources", "data source connection", "database connection", "source failed test"],
    },
    {
        "group": "pipelines",
        "step_index": 7,
        "title": "Add a data source",
        "content": "This opens the window where you connect a database or another source.",
        "task": "add_data_source",
        "keywords": [
            "add data source",
            "new data source",
            "add a database",
            "create data source",
            "add a source",
            "connect a source",
            "connect database",
        ],
    },
    {
        "group": "pipelines",
        "step_index": 8,
        "title": "Choose the kind of source",
        "content": "Pick what you connect to, for example a database.",
        "keywords": ["kind of source", "type of source", "source type", "choose database type"],
    },
    {
        "group": "pipelines",
        "step_index": 9,
        "title": "Say how to reach it",
        "content": "Name the source and fill in its address and login. Passwords stay hidden.",
        "keywords": ["source address", "source login", "database password", "connection details", "database host"],
    },
    {
        "group": "pipelines",
        "step_index": 10,
        "title": "Test it and share it",
        "content": "Test the source, choose who can use it and save it.",
        "keywords": ["test data source", "test the connection", "share data source", "who can use the source"],
    },
    {
        "group": "pipelines",
        "step_index": 11,
        "title": "Describe your data",
        "content": "A data contract says what your data looks like and which checks it must pass.",
        "keywords": ["contracts page", "open the contracts page", "describe my data"],
    },
    {
        "group": "dataContracts",
        "step_index": 0,
        "title": "Create a data contract",
        "content": "Write down the columns, their types and the quality rules your data must follow.",
        "task": "create_contract",
        "keywords": ["create contract", "create data contract", "new contract", "write contract", "add contract"],
    },
    {
        "group": "dataContracts",
        "step_index": 1,
        "title": "Name and describe the data contract",
        "content": "Name the data contract, set its status and describe the data.",
        "keywords": ["contract name", "contract status", "describe the contract", "contract description"],
    },
    {
        "group": "dataContracts",
        "step_index": 2,
        "title": "Describe the columns",
        "content": "List the columns with their type and rules.",
        "keywords": ["contract schema", "contract columns", "column types", "define fields", "add a column"],
    },
    {
        "group": "dataContracts",
        "step_index": 3,
        "title": "Add a few example rows",
        "content": "Type example rows to check the columns.",
        "keywords": ["sample data", "example rows", "sample rows"],
    },
    {
        "group": "dataContracts",
        "step_index": 4,
        "title": "Add quality checks (optional)",
        "content": "Add checks the data must pass every time it is loaded.",
        "keywords": ["quality checks", "add quality check", "quality rules", "data quality rule"],
    },
    {
        "group": "dataContracts",
        "step_index": 5,
        "title": "Whose data contracts you see",
        "content": "Tabs for the data contracts you created, the ones of your team, and the ones shared with you.",
        "keywords": ["contracts created by me", "team contracts", "contracts shared with me", "contracts tabs"],
    },
    {
        "group": "dataContracts",
        "step_index": 6,
        "title": "Filter the data contracts",
        "content": "Show only the active, draft or deprecated data contracts.",
        "keywords": ["filter contracts", "draft contracts", "deprecated contracts", "active contracts"],
    },
    {
        "group": "dataContracts",
        "step_index": 7,
        "title": "Your data contracts",
        "content": "Every data contract is listed. Open one to read it, edit it or see which data products use it.",
        "keywords": ["list of contracts", "see all contracts", "edit contract", "open contract"],
    },
    {
        "group": "dataContracts",
        "step_index": 8,
        "title": "Publish your data",
        "content": "Data products are what your team shares with others.",
        "keywords": ["go to data products", "products page", "publish my data", "share data"],
    },
    {
        "group": "dataProducts",
        "step_index": 0,
        "title": "Create a data product",
        "content": "A data product joins a pipeline and a data contract into something others can use.",
        "task": "create_data_product",
        "keywords": ["create data product", "new data product", "add data product", "make a product", "create product"],
    },
    {
        "group": "dataProducts",
        "step_index": 1,
        "title": "Name and describe the data product",
        "content": "Name the data product and say what it is for.",
        "keywords": ["product name", "describe the product", "product description"],
    },
    {
        "group": "dataProducts",
        "step_index": 2,
        "title": "Choose when it updates",
        "content": "Choose how often the data product is refreshed.",
        "keywords": ["product schedule", "how often it updates", "refresh schedule", "update frequency"],
    },
    {
        "group": "dataProducts",
        "step_index": 3,
        "title": "Pick the pipeline that feeds it",
        "content": "Choose the pipeline whose data goes into the data product.",
        "keywords": ["product pipeline", "which pipeline feeds", "link a pipeline"],
    },
    {
        "group": "dataProducts",
        "step_index": 4,
        "title": "Decide who can use it",
        "content": "Choose who can see the data product, its domain and its tags.",
        "keywords": [
            "product visibility",
            "product domain",
            "product tags",
            "who can see the product",
            "make product public",
            "make product private",
        ],
    },
    {
        "group": "dataProducts",
        "step_index": 5,
        "title": "Link a data contract",
        "content": "Pick the data contract that describes the data product.",
        "keywords": ["link a contract", "product contract", "attach contract"],
    },
    {
        "group": "dataProducts",
        "step_index": 6,
        "title": "Check and create",
        "content": "Read through everything and create the data product.",
        "keywords": ["review the product", "check before creating", "product summary"],
    },
    {
        "group": "dataProducts",
        "step_index": 7,
        "title": "The quick way",
        "content": "One guided flow for the pipeline, the data contract and the data product details, starting from nothing.",
        "keywords": [
            "lightweight data product",
            "quick product",
            "start from scratch",
            "all in one product",
            "lightweight product",
        ],
    },
    {
        "group": "dataProducts",
        "step_index": 8,
        "title": "Whose data products you see",
        "content": "Tabs for the data products you created, the ones of your team, and the ones shared with you.",
        "keywords": ["products created by me", "team products", "products shared with me", "granted access products"],
    },
    {
        "group": "dataProducts",
        "step_index": 9,
        "title": "Filter your data products",
        "content": "Narrow the list by visibility or by tags.",
        "keywords": ["filter products", "filter data products", "products by tags", "products by visibility"],
    },
    {
        "group": "dataProducts",
        "step_index": 10,
        "title": "Your data products",
        "content": "Every data product with its quality. Open one to see its data, its checks and who uses it.",
        "keywords": ["list of products", "see all products", "product quality", "open data product"],
    },
    {
        "group": "dataProducts",
        "step_index": 11,
        "title": "Find what others share",
        "content": "The catalogue holds the data shared across the platform.",
        "keywords": ["catalogue page", "open the catalogue", "data shared by others"],
    },
    {
        "group": "catalog",
        "step_index": 0,
        "title": "Search the catalogue",
        "content": "Type a few words to find data products by name or description.",
        "keywords": ["search catalogue", "search catalog", "find data product", "look for data", "search products"],
    },
    {
        "group": "catalog",
        "step_index": 1,
        "title": "Filter by domain and tags",
        "content": "Narrow the catalogue to one domain or to some tags.",
        "keywords": ["filter catalogue", "filter by domain", "filter by tags", "catalogue domain"],
    },
    {
        "group": "catalog",
        "step_index": 2,
        "title": "Open or request access",
        "content": "Open a data product you can see, or ask its owners for access.",
        "keywords": ["request access", "ask for access", "access to data product", "get access"],
    },
]

_TEAM_ADMIN_KEYWORDS_FR = {
    ("dashboard", 0): [
        "vue d'ensemble de l'equipe",
        "chiffres du tableau de bord",
        "equipe en un coup d'oeil",
        "combien de pipelines",
    ],
    ("dashboard", 1): ["graphique de croissance", "evolution dans le temps", "evolution par mois"],
    ("dashboard", 2): ["demande votre attention", "pipelines en echec", "produits en erreur", "statistiques rapides"],
    ("dashboard", 3): [
        "examiner une demande d'acces",
        "accepter une demande d'acces",
        "refuser une demande d'acces",
        "demandes recues",
    ],
    ("dashboard", 4): ["activite recente", "flux d'activite", "derniers changements"],
    ("dashboard", 5): ["gerer les membres", "page des comptes", "ouvrir les comptes", "personnes de mon equipe"],
    ("accounts", 0): [
        "inviter un membre",
        "inviter quelqu'un",
        "ajouter un membre",
        "inviter un utilisateur",
        "nouveau membre",
    ],
    ("accounts", 1): ["e-mail de l'invitation", "saisir l'e-mail", "adresse e-mail de l'invite"],
    ("accounts", 2): ["note personnelle", "message d'invitation", "message de bienvenue"],
    ("accounts", 3): ["langue de l'invitation", "anglais ou francais", "langue du message d'invitation"],
    ("accounts", 4): ["envoyer l'invitation", "envoyer une invitation", "valider l'invitation"],
    ("accounts", 5): ["liste des membres", "voir tous les membres", "desactiver un compte", "supprimer un membre"],
    ("accounts", 6): ["filtrer les comptes", "filtrer les membres", "comptes actifs inactifs"],
    ("accounts", 7): ["invitations en attente", "suivre les invitations", "invitations non acceptees"],
    ("accounts", 8): ["renvoyer une invitation", "annuler une invitation", "invitation qui expire"],
    ("accounts", 9): ["page des pipelines", "ouvrir les pipelines", "faire entrer les donnees"],
    ("pipelines", 0): ["creer un pipeline", "nouveau pipeline", "construire un pipeline", "ajouter un pipeline"],
    ("pipelines", 1): ["modele de pipeline", "choisir un modele", "quel modele"],
    ("pipelines", 2): ["nom du pipeline", "nommer le pipeline", "description du pipeline"],
    ("pipelines", 3): ["charger un pipeline", "importer un pipeline", "fichier de pipeline"],
    ("pipelines", 4): ["filtrer les pipelines", "pipelines valides", "pipelines invalides"],
    ("pipelines", 5): ["liste des pipelines", "voir tous les pipelines", "lancer un pipeline", "modifier un pipeline"],
    ("pipelines", 6): ["sources de donnees", "connexion base de donnees", "source en echec"],
    ("pipelines", 7): [
        "ajouter une source de donnees",
        "nouvelle source de donnees",
        "ajouter une base de donnees",
        "creer une source",
        "connecter une base",
    ],
    ("pipelines", 8): ["type de source", "choisir le type de source", "genre de source"],
    ("pipelines", 9): [
        "adresse de la source",
        "identifiant de la source",
        "mot de passe de la base",
        "details de connexion",
    ],
    ("pipelines", 10): ["tester la source", "tester la connexion", "partager la source"],
    ("pipelines", 11): ["page des contrats", "ouvrir les contrats", "decrire mes donnees"],
    ("dataContracts", 0): ["creer un contrat", "creer un contrat de donnees", "nouveau contrat", "ajouter un contrat"],
    ("dataContracts", 1): ["nom du contrat", "statut du contrat", "decrire le contrat"],
    ("dataContracts", 2): ["schema du contrat", "colonnes du contrat", "types de colonnes", "ajouter une colonne"],
    ("dataContracts", 3): ["donnees d'exemple", "lignes d'exemple"],
    ("dataContracts", 4): ["controles de qualite", "ajouter un controle de qualite", "regle de qualite des donnees"],
    ("dataContracts", 5): ["contrats crees par moi", "contrats de l'equipe", "contrats partages avec moi"],
    ("dataContracts", 6): ["filtrer les contrats", "contrats en brouillon", "contrats obsoletes", "contrats actifs"],
    ("dataContracts", 7): ["liste des contrats", "voir tous les contrats", "modifier un contrat", "ouvrir un contrat"],
    ("dataContracts", 8): ["page des produits", "ouvrir les produits", "publier mes donnees", "partager des donnees"],
    ("dataProducts", 0): [
        "creer un produit de donnees",
        "nouveau produit de donnees",
        "ajouter un produit",
        "creer un produit",
    ],
    ("dataProducts", 1): ["nom du produit", "decrire le produit", "description du produit"],
    ("dataProducts", 2): ["planification du produit", "frequence de mise a jour", "quand il se met a jour"],
    ("dataProducts", 3): ["pipeline du produit", "quel pipeline alimente", "lier un pipeline"],
    ("dataProducts", 4): ["visibilite du produit", "domaine du produit", "etiquettes du produit"],
    ("dataProducts", 5): ["lier un contrat", "contrat du produit", "associer un contrat"],
    ("dataProducts", 6): ["verifier le produit", "recapitulatif du produit", "verifier avant de creer"],
    ("dataProducts", 7): ["produit de donnees leger", "produit rapide", "partir de zero", "produit leger"],
    ("dataProducts", 8): [
        "produits crees par moi",
        "produits de l'equipe",
        "produits partages avec moi",
        "acces accorde",
    ],
    ("dataProducts", 9): ["filtrer les produits", "produits par etiquettes", "produits par visibilite"],
    ("dataProducts", 10): ["liste des produits", "voir tous les produits", "qualite du produit", "ouvrir un produit"],
    ("dataProducts", 11): ["page du catalogue", "ouvrir le catalogue", "donnees partagees par d'autres"],
    ("catalog", 0): [
        "chercher dans le catalogue",
        "rechercher un produit",
        "trouver des donnees",
        "recherche catalogue",
    ],
    ("catalog", 1): ["filtrer le catalogue", "filtrer par domaine", "filtrer par etiquettes"],
    ("catalog", 2): ["demander l'acces", "demander un acces", "obtenir l'acces", "acces a un produit"],
}
for _step in TEAM_ADMIN_TOUR_STEPS:
    _step["keywords_fr"] = _TEAM_ADMIN_KEYWORDS_FR.get((_step["group"], _step["step_index"]), [])

# The standard user's tour (SPEED-2152): their dashboard, Discover, the same
# data work as a team admin (the same steps, see dataWorkTour.ts), asking for
# access, charts, dashboards and the audit trail.
STANDARD_USER_TOUR_STEPS = [
    {
        "group": "dashboard",
        "step_index": 0,
        "title": "Your work at a glance",
        "content": "Your data products, the data products you can use, your waiting requests and your pipelines.",
        "keywords": ["dashboard numbers", "how many products", "numbers on my dashboard", "dashboard overview"],
    },
    {
        "group": "dashboard",
        "step_index": 1,
        "title": "What you did, month by month",
        "content": "Your data products, pipeline runs and requests sent, month by month.",
        "keywords": ["activity chart", "monthly activity", "activity over time"],
    },
    {
        "group": "dashboard",
        "step_index": 2,
        "title": "Where your requests stand",
        "content": "How many of your requests wait, were accepted or declined.",
        "keywords": ["requests overview", "my requests status", "access overview"],
    },
    {
        "group": "dashboard",
        "step_index": 3,
        "title": "Picked for you",
        "content": "Data products you may want, chosen from what you use.",
        "keywords": ["suggested products", "recommended products", "products suggested for me"],
    },
    {
        "group": "dashboard",
        "step_index": 4,
        "title": "Look around",
        "content": "Discover lets you browse everything on the platform.",
        "keywords": ["discover page", "browse everything", "open discover"],
    },
    {
        "group": "discover",
        "step_index": 0,
        "title": "Pick what to look at",
        "content": "Choose a kind of thing to browse.",
        "keywords": ["browse by type", "kinds of things", "discover tiles"],
    },
    {
        "group": "discover",
        "step_index": 1,
        "title": "Browse the results",
        "content": "Everything of that kind you can see.",
        "keywords": ["discover results", "browse results", "explore results"],
    },
    {
        "group": "discover",
        "step_index": 2,
        "title": "Bring data in",
        "content": "Pipelines bring data into SpeedyMesh.",
        "keywords": ["pipelines page", "open the pipelines page", "bring data in"],
    },
    {
        "group": "pipelines",
        "step_index": 0,
        "title": "Create a pipeline",
        "content": "Start a new pipeline and build it step by step in the pipeline editor.",
        "task": "create_pipeline",
        "keywords": ["create pipeline", "new pipeline", "build pipeline", "add pipeline", "how to make a pipeline"],
    },
    {
        "group": "pipelines",
        "step_index": 1,
        "title": "Pick where the data comes from",
        "content": "A pipeline starts from a template that matches the source of the data.",
        "keywords": ["pipeline template", "choose a template", "which template", "pipeline source type"],
    },
    {
        "group": "pipelines",
        "step_index": 2,
        "title": "Name your pipeline",
        "content": "Give the pipeline a name and a description, and fill in what the template needs.",
        "keywords": ["pipeline name", "name the pipeline", "pipeline description"],
    },
    {
        "group": "pipelines",
        "step_index": 3,
        "title": "Upload a pipeline",
        "content": "Already have a pipeline file? Upload it instead of building it again.",
        "keywords": ["upload pipeline", "import pipeline", "pipeline file", "hpl file"],
    },
    {
        "group": "pipelines",
        "step_index": 4,
        "title": "Filter your pipelines",
        "content": "Show only the valid pipelines, or only the ones that need fixing.",
        "keywords": ["filter pipelines", "valid pipelines", "invalid pipelines", "broken pipelines"],
    },
    {
        "group": "pipelines",
        "step_index": 5,
        "title": "Your pipelines",
        "content": "The pipelines you created are listed here. Open one to edit it, run it or follow its runs.",
        "keywords": ["list of pipelines", "see all pipelines", "run pipeline", "edit pipeline", "pipeline runs"],
    },
    {
        "group": "pipelines",
        "step_index": 6,
        "title": "Your data sources",
        "content": "The databases and files your pipelines read from, and whether their last test passed.",
        "keywords": ["data sources", "data source connection", "database connection", "source failed test"],
    },
    {
        "group": "pipelines",
        "step_index": 7,
        "title": "Add a data source",
        "content": "This opens the window where you connect a database or another source.",
        "task": "add_data_source",
        "keywords": [
            "add data source",
            "new data source",
            "add a database",
            "create data source",
            "add a source",
            "connect a source",
            "connect database",
        ],
    },
    {
        "group": "pipelines",
        "step_index": 8,
        "title": "Choose the kind of source",
        "content": "Pick what you connect to, for example a database.",
        "keywords": ["kind of source", "type of source", "source type", "choose database type"],
    },
    {
        "group": "pipelines",
        "step_index": 9,
        "title": "Say how to reach it",
        "content": "Name the source and fill in its address and login. Passwords stay hidden.",
        "keywords": ["source address", "source login", "database password", "connection details", "database host"],
    },
    {
        "group": "pipelines",
        "step_index": 10,
        "title": "Test it and share it",
        "content": "Test the source, choose who can use it and save it.",
        "keywords": ["test data source", "test the connection", "share data source", "who can use the source"],
    },
    {
        "group": "pipelines",
        "step_index": 11,
        "title": "Describe your data",
        "content": "A data contract says what your data looks like and which checks it must pass.",
        "keywords": ["contracts page", "open the contracts page", "describe my data"],
    },
    {
        "group": "dataContracts",
        "step_index": 0,
        "title": "Create a data contract",
        "content": "Write down the columns, their types and the quality rules your data must follow.",
        "task": "create_contract",
        "keywords": ["create contract", "create data contract", "new contract", "write contract", "add contract"],
    },
    {
        "group": "dataContracts",
        "step_index": 1,
        "title": "Name and describe the data contract",
        "content": "Name the data contract, set its status and describe the data.",
        "keywords": ["contract name", "contract status", "describe the contract", "contract description"],
    },
    {
        "group": "dataContracts",
        "step_index": 2,
        "title": "Describe the columns",
        "content": "List the columns with their type and rules.",
        "keywords": ["contract schema", "contract columns", "column types", "define fields", "add a column"],
    },
    {
        "group": "dataContracts",
        "step_index": 3,
        "title": "Add a few example rows",
        "content": "Type example rows to check the columns.",
        "keywords": ["sample data", "example rows", "sample rows"],
    },
    {
        "group": "dataContracts",
        "step_index": 4,
        "title": "Add quality checks (optional)",
        "content": "Add checks the data must pass every time it is loaded.",
        "keywords": ["quality checks", "add quality check", "quality rules", "data quality rule"],
    },
    {
        "group": "dataContracts",
        "step_index": 5,
        "title": "Whose data contracts you see",
        "content": "Tabs for the data contracts you created, the ones of your team, and the ones shared with you.",
        "keywords": ["contracts created by me", "team contracts", "contracts shared with me", "contracts tabs"],
    },
    {
        "group": "dataContracts",
        "step_index": 6,
        "title": "Filter the data contracts",
        "content": "Show only the active, draft or deprecated data contracts.",
        "keywords": ["filter contracts", "draft contracts", "deprecated contracts", "active contracts"],
    },
    {
        "group": "dataContracts",
        "step_index": 7,
        "title": "Your data contracts",
        "content": "Every data contract is listed. Open one to read it, edit it or see which data products use it.",
        "keywords": ["list of contracts", "see all contracts", "edit contract", "open contract"],
    },
    {
        "group": "dataContracts",
        "step_index": 8,
        "title": "Publish your data",
        "content": "Data products are what your team shares with others.",
        "keywords": ["go to data products", "products page", "publish my data", "share data"],
    },
    {
        "group": "dataProducts",
        "step_index": 0,
        "title": "Create a data product",
        "content": "A data product joins a pipeline and a data contract into something others can use.",
        "task": "create_data_product",
        "keywords": ["create data product", "new data product", "add data product", "make a product", "create product"],
    },
    {
        "group": "dataProducts",
        "step_index": 1,
        "title": "Name and describe the data product",
        "content": "Name the data product and say what it is for.",
        "keywords": ["product name", "describe the product", "product description"],
    },
    {
        "group": "dataProducts",
        "step_index": 2,
        "title": "Choose when it updates",
        "content": "Choose how often the data product is refreshed.",
        "keywords": ["product schedule", "how often it updates", "refresh schedule", "update frequency"],
    },
    {
        "group": "dataProducts",
        "step_index": 3,
        "title": "Pick the pipeline that feeds it",
        "content": "Choose the pipeline whose data goes into the data product.",
        "keywords": ["product pipeline", "which pipeline feeds", "link a pipeline"],
    },
    {
        "group": "dataProducts",
        "step_index": 4,
        "title": "Decide who can use it",
        "content": "Choose who can see the data product, its domain and its tags.",
        "keywords": [
            "product visibility",
            "product domain",
            "product tags",
            "who can see the product",
            "make product public",
            "make product private",
        ],
    },
    {
        "group": "dataProducts",
        "step_index": 5,
        "title": "Link a data contract",
        "content": "Pick the data contract that describes the data product.",
        "keywords": ["link a contract", "product contract", "attach contract"],
    },
    {
        "group": "dataProducts",
        "step_index": 6,
        "title": "Check and create",
        "content": "Read through everything and create the data product.",
        "keywords": ["review the product", "check before creating", "product summary"],
    },
    {
        "group": "dataProducts",
        "step_index": 7,
        "title": "The quick way",
        "content": "One guided flow for the pipeline, the data contract and the data product details, starting from nothing.",
        "keywords": [
            "lightweight data product",
            "quick product",
            "start from scratch",
            "all in one product",
            "lightweight product",
        ],
    },
    {
        "group": "dataProducts",
        "step_index": 8,
        "title": "Whose data products you see",
        "content": "Tabs for the data products you created, the ones of your team, and the ones shared with you.",
        "keywords": ["products created by me", "team products", "products shared with me", "granted access products"],
    },
    {
        "group": "dataProducts",
        "step_index": 9,
        "title": "Filter your data products",
        "content": "Narrow the list by visibility or by tags.",
        "keywords": ["filter products", "filter data products", "products by tags", "products by visibility"],
    },
    {
        "group": "dataProducts",
        "step_index": 10,
        "title": "Your data products",
        "content": "Every data product with its quality. Open one to see its data, its checks and who uses it.",
        "keywords": ["list of products", "see all products", "product quality", "open data product"],
    },
    {
        "group": "dataProducts",
        "step_index": 11,
        "title": "Find what others share",
        "content": "The catalogue holds the data shared across the platform.",
        "keywords": ["catalogue page", "open the catalogue", "data shared by others"],
    },
    {
        "group": "catalog",
        "step_index": 0,
        "title": "Search the catalogue",
        "content": "Type a few words to find data products by name or description.",
        "keywords": ["search catalogue", "search catalog", "find data product", "look for data", "search products"],
    },
    {
        "group": "catalog",
        "step_index": 1,
        "title": "Filter by domain and tags",
        "content": "Narrow the catalogue to one domain or to some tags.",
        "keywords": ["filter catalogue", "filter by domain", "filter by tags", "catalogue domain"],
    },
    {
        "group": "catalog",
        "step_index": 2,
        "title": "Open or request access",
        "content": "Open a data product you can see, or ask its owners for access.",
        "keywords": ["open a product", "view product details", "catalogue results"],
    },
    {
        "group": "catalog",
        "step_index": 3,
        "title": "Ask for access",
        "content": "Click Request access on a locked data product's card.",
        "task": "request_access",
        "keywords": [
            "request access",
            "ask for access",
            "get access to a product",
            "access to data product",
            "access locked product",
            "request access to data",
        ],
    },
    {
        "group": "catalog",
        "step_index": 4,
        "title": "Say why you need it",
        "content": "Pick the reason for the request, then send it.",
        "keywords": ["access request reason", "why I need access", "request purpose", "purpose of the request"],
    },
    {
        "group": "catalog",
        "step_index": 5,
        "title": "Follow your requests",
        "content": "Access requests: follow what you asked for and answer what others ask.",
        "keywords": ["access requests page", "open access requests"],
    },
    {
        "group": "accessRequests",
        "step_index": 0,
        "title": "Requests at a glance",
        "content": "Requests received, waiting for you, sent, and waiting for others.",
        "keywords": ["requests numbers", "requests summary"],
    },
    {
        "group": "accessRequests",
        "step_index": 1,
        "title": "Requests for your data",
        "content": "Accept or decline what others ask for your data.",
        "keywords": [
            "approve access request",
            "decline access request",
            "review access request",
            "requests received",
            "requests for my data",
        ],
    },
    {
        "group": "accessRequests",
        "step_index": 2,
        "title": "Requests you sent",
        "content": "The requests you sent and their answer.",
        "keywords": [
            "requests I sent",
            "sent requests",
            "status of my request",
            "follow my requests",
            "track my requests",
        ],
    },
    {
        "group": "accessRequests",
        "step_index": 3,
        "title": "Filter the requests",
        "content": "Show only waiting, accepted or declined requests.",
        "keywords": ["filter requests", "pending requests", "declined requests"],
    },
    {
        "group": "accessRequests",
        "step_index": 4,
        "title": "Make charts",
        "content": "Charts turn data into pictures.",
        "keywords": ["charts page", "open the charts"],
    },
    {
        "group": "charts",
        "step_index": 0,
        "title": "Create a chart",
        "content": "Opens the chart builder in a new tab.",
        "keywords": ["create chart", "new chart", "make a chart", "build a chart"],
    },
    {
        "group": "charts",
        "step_index": 1,
        "title": "Find a chart",
        "content": "Search charts by name.",
        "keywords": ["search charts", "find a chart"],
    },
    {
        "group": "charts",
        "step_index": 2,
        "title": "Filter the charts",
        "content": "Show one kind of chart or change the order.",
        "keywords": ["filter charts", "chart type", "sort charts"],
    },
    {
        "group": "charts",
        "step_index": 3,
        "title": "Your charts",
        "content": "All the charts you can see.",
        "keywords": ["list of charts", "see all charts", "open a chart"],
    },
    {
        "group": "charts",
        "step_index": 4,
        "title": "Put charts together",
        "content": "Dashboards bring several charts together.",
        "keywords": ["dashboards page", "open the dashboards"],
    },
    {
        "group": "dashboards",
        "step_index": 0,
        "title": "Create a dashboard",
        "content": "Opens the dashboard builder in a new tab.",
        "keywords": ["create dashboard", "new dashboard", "make a dashboard", "build a dashboard"],
    },
    {
        "group": "dashboards",
        "step_index": 1,
        "title": "Filter the dashboards",
        "content": "Show published dashboards, drafts or favourites.",
        "keywords": [
            "filter dashboards",
            "published dashboards",
            "draft dashboards",
            "favourite dashboards",
            "favorite dashboards",
        ],
    },
    {
        "group": "dashboards",
        "step_index": 2,
        "title": "Your dashboards",
        "content": "All the dashboards you can see.",
        "keywords": ["list of dashboards", "see all dashboards", "add to favourites"],
    },
    {
        "group": "dashboards",
        "step_index": 3,
        "title": "See what happened",
        "content": "The audit trail is a record of what happened.",
        "keywords": ["audit trail page", "open the audit trail"],
    },
    {
        "group": "auditTrail",
        "step_index": 0,
        "title": "Search the record",
        "content": "Search what happened to something.",
        "keywords": ["search audit trail", "search history", "find what happened"],
    },
    {
        "group": "auditTrail",
        "step_index": 1,
        "title": "The record",
        "content": "Each line is something that happened.",
        "keywords": ["audit log", "history of changes", "who changed what", "audit trail record"],
    },
]

_STANDARD_USER_KEYWORDS_FR = {
    ("dashboard", 0): ["chiffres du tableau de bord", "resume du tableau de bord", "combien de produits"],
    ("dashboard", 1): ["graphique d'activite", "activite par mois", "activite dans le temps"],
    ("dashboard", 2): ["etat de mes demandes", "apercu des acces", "statut de mes demandes"],
    ("dashboard", 3): ["dernieres demandes", "demandes recentes"],
    ("dashboard", 4): ["produits suggeres", "produits recommandes", "choisis pour moi"],
    ("dashboard", 5): ["aller a decouvrir", "page decouvrir", "tout parcourir"],
    ("discover", 0): ["parcourir par type", "types de choses", "tuiles decouvrir"],
    ("discover", 1): ["resultats de decouvrir", "parcourir les resultats"],
    ("discover", 2): ["page des pipelines", "ouvrir les pipelines", "faire entrer les donnees"],
    ("pipelines", 0): ["creer un pipeline", "nouveau pipeline", "construire un pipeline", "ajouter un pipeline"],
    ("pipelines", 1): ["modele de pipeline", "choisir un modele", "quel modele"],
    ("pipelines", 2): ["nom du pipeline", "nommer le pipeline", "description du pipeline"],
    ("pipelines", 3): ["charger un pipeline", "importer un pipeline", "fichier de pipeline"],
    ("pipelines", 4): ["filtrer les pipelines", "pipelines valides", "pipelines invalides"],
    ("pipelines", 5): ["liste des pipelines", "voir tous les pipelines", "lancer un pipeline", "modifier un pipeline"],
    ("pipelines", 6): ["sources de donnees", "connexion base de donnees", "source en echec"],
    ("pipelines", 7): [
        "ajouter une source de donnees",
        "nouvelle source de donnees",
        "ajouter une base de donnees",
        "creer une source",
        "connecter une base",
    ],
    ("pipelines", 8): ["type de source", "choisir le type de source", "genre de source"],
    ("pipelines", 9): [
        "adresse de la source",
        "identifiant de la source",
        "mot de passe de la base",
        "details de connexion",
    ],
    ("pipelines", 10): ["tester la source", "tester la connexion", "partager la source"],
    ("pipelines", 11): ["page des contrats", "ouvrir les contrats", "decrire mes donnees"],
    ("dataContracts", 0): ["creer un contrat", "creer un contrat de donnees", "nouveau contrat", "ajouter un contrat"],
    ("dataContracts", 1): ["nom du contrat", "statut du contrat", "decrire le contrat"],
    ("dataContracts", 2): ["schema du contrat", "colonnes du contrat", "types de colonnes", "ajouter une colonne"],
    ("dataContracts", 3): ["donnees d'exemple", "lignes d'exemple"],
    ("dataContracts", 4): ["controles de qualite", "ajouter un controle de qualite", "regle de qualite des donnees"],
    ("dataContracts", 5): ["contrats crees par moi", "contrats de l'equipe", "contrats partages avec moi"],
    ("dataContracts", 6): ["filtrer les contrats", "contrats en brouillon", "contrats obsoletes", "contrats actifs"],
    ("dataContracts", 7): ["liste des contrats", "voir tous les contrats", "modifier un contrat", "ouvrir un contrat"],
    ("dataContracts", 8): ["page des produits", "ouvrir les produits", "publier mes donnees", "partager des donnees"],
    ("dataProducts", 0): [
        "creer un produit de donnees",
        "nouveau produit de donnees",
        "ajouter un produit",
        "creer un produit",
    ],
    ("dataProducts", 1): ["nom du produit", "decrire le produit", "description du produit"],
    ("dataProducts", 2): ["planification du produit", "frequence de mise a jour", "quand il se met a jour"],
    ("dataProducts", 3): ["pipeline du produit", "quel pipeline alimente", "lier un pipeline"],
    ("dataProducts", 4): ["visibilite du produit", "domaine du produit", "etiquettes du produit"],
    ("dataProducts", 5): ["lier un contrat", "contrat du produit", "associer un contrat"],
    ("dataProducts", 6): ["verifier le produit", "recapitulatif du produit", "verifier avant de creer"],
    ("dataProducts", 7): ["produit de donnees leger", "produit rapide", "partir de zero", "produit leger"],
    ("dataProducts", 8): [
        "produits crees par moi",
        "produits de l'equipe",
        "produits partages avec moi",
        "acces accorde",
    ],
    ("dataProducts", 9): ["filtrer les produits", "produits par etiquettes", "produits par visibilite"],
    ("dataProducts", 10): ["liste des produits", "voir tous les produits", "qualite du produit", "ouvrir un produit"],
    ("dataProducts", 11): ["page du catalogue", "ouvrir le catalogue", "donnees partagees par d'autres"],
    ("catalog", 0): [
        "chercher dans le catalogue",
        "rechercher un produit",
        "trouver des donnees",
        "recherche catalogue",
    ],
    ("catalog", 1): ["filtrer le catalogue", "filtrer par domaine", "filtrer par etiquettes"],
    ("catalog", 2): ["details du produit", "resultats du catalogue", "ouvrir un produit du catalogue"],
    ("catalog", 3): [
        "demander l'acces",
        "demander un acces",
        "obtenir l'acces",
        "acces a un produit",
        "produit verrouille",
    ],
    ("catalog", 4): ["raison de la demande", "pourquoi j'ai besoin", "objectif de la demande"],
    ("catalog", 5): ["page des demandes d'acces", "ouvrir les demandes d'acces"],
    ("accessRequests", 0): ["chiffres des demandes", "resume des demandes"],
    ("accessRequests", 1): [
        "accepter une demande d'acces",
        "refuser une demande d'acces",
        "examiner une demande",
        "demandes recues",
    ],
    ("accessRequests", 2): [
        "demandes envoyees",
        "mes demandes envoyees",
        "statut de ma demande",
        "suivre mes demandes",
    ],
    ("accessRequests", 3): ["filtrer les demandes", "demandes en attente", "demandes refusees"],
    ("accessRequests", 4): ["page des graphiques", "aller aux graphiques"],
    ("charts", 0): ["creer un graphique", "nouveau graphique", "faire un graphique"],
    ("charts", 1): ["chercher un graphique", "trouver un graphique"],
    ("charts", 2): ["filtrer les graphiques", "type de graphique", "trier les graphiques"],
    ("charts", 3): ["liste des graphiques", "voir tous les graphiques", "ouvrir un graphique"],
    ("charts", 4): ["page des tableaux de bord", "aller aux tableaux de bord"],
    ("dashboards", 0): ["creer un tableau de bord", "nouveau tableau de bord"],
    ("dashboards", 1): ["filtrer les tableaux de bord", "tableaux de bord publies", "tableaux de bord favoris"],
    ("dashboards", 2): ["liste des tableaux de bord", "voir tous les tableaux de bord", "ajouter aux favoris"],
    ("dashboards", 3): ["page du journal d'audit", "aller au journal d'audit"],
    ("auditTrail", 0): ["chercher dans le journal", "chercher dans l'historique"],
    ("auditTrail", 1): ["journal d'audit", "historique des changements", "qui a change quoi"],
}
for _step in STANDARD_USER_TOUR_STEPS:
    _step["keywords_fr"] = _STANDARD_USER_KEYWORDS_FR.get((_step["group"], _step["step_index"]), [])

# The steps a role is answered with, by realm role. A role that is not here has
# no guided tour, and so no assistant. Listed most privileged first: someone who
# holds several of these roles gets the first one's tour, as on the screens.
TOUR_STEPS_BY_ROLE = {
    "super_admin": SUPER_ADMIN_TOUR_STEPS,
    "organization_admin": ORG_ADMIN_TOUR_STEPS,
    "team_admin": TEAM_ADMIN_TOUR_STEPS,
    "standard_user": STANDARD_USER_TOUR_STEPS,
}

MAX_QUESTION_LENGTH = 300


# --- Local fuzzy matcher (no external API, no cost) -----------------------
#
# Scores the question against each step's title and hand-written `keywords`
# by significant-word overlap, with a per-word fuzzy (typo-tolerant)
# comparison via difflib. Small, fixed step count (24, 21, 52 and 64) makes this reliable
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
