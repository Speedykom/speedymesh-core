# custom/api.py
from flask import Blueprint, request, jsonify
from superset import db, security_manager
from sqlalchemy import create_engine, MetaData
from flask_appbuilder.security.sqla.models import Role
api_bp = Blueprint('api', __name__)

""" 
Can use create_engine, superset.db or security_manager etc for deeper access to superset's internals
and expose to /custom/ api.  
"""
@api_bp.route('/test')
def test():
    return jsonify(message="custom superset api works!")

@api_bp.route("/list-roles", methods=["GET"])
def list_roles():
    try:
        roles = db.session.query(Role).all()
        result = [{"id": role.id, "name": role.name} for role in roles]
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

def ensure_base_perms(role: Role) -> None:
    """
    Ensure the role has base consumer permissions.
    """
    perm_view = security_manager.add_permission_view_menu("can_samples", "Datasource")
    if perm_view not in role.permissions:
        role.permissions.append(perm_view)

@api_bp.route("/grant-dataset-access", methods=["POST"])
def grant_dataset_access():
    """
    Grant a role access to a Druid datasource.
    """
    try:
        data = request.get_json()
        role_name = data.get("role_name")
        dataset_name = data.get("dataset_name")
        dataset_id = data.get("dataset_id")
        cluster_name = data.get("cluster_name", "Apache Druid")
        if not role_name or not dataset_id:
            return jsonify({"error": "role_name and dataset_id required"}), 400


        role = security_manager.find_role(role_name) or security_manager.add_role(role_name)
        
        # Minimal required perms    
        ensure_base_perms(role)

        # Dataset-scoped permission
        perm_name = f"[{cluster_name}].[{dataset_name}](id:{dataset_id})"

        perm_view = security_manager.add_permission_view_menu(
            "datasource_access", 
            perm_name            
        )

        # Give permission to role (if not already granted)
        if perm_view not in role.permissions:
            role.permissions.append(perm_view)

        db.session.commit()
        return jsonify({
            "message": "Role permissions updated",
            "role": role_name,
            "added": {
                "base": ["can_samples/Datasource"],
                "dataset": f"datasource_access/{perm_name}",
            }
        }), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500
