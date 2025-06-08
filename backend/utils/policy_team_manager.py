"""
Policy Team Management Utilities

This module handles the automatic creation and management of the "Governance Group" (Policy Team)
that ensures super admins and organization admins are automatically assigned governance responsibilities.
"""

from utils.keycloak_auth import get_keycloak_admin
from keycloak.exceptions import KeycloakPostError
import logging

logger = logging.getLogger(__name__)

POLICY_TEAM_NAME = "Governance Group"
POLICY_TEAM_DESCRIPTION = "Policy and governance team with super admins and organization admins"

class PolicyTeamManager:
    """Manages the policy team creation and membership"""
    
    def __init__(self):
        self.keycloak_admin = get_keycloak_admin()
    
    def ensure_policy_team_exists(self):
        """
        Ensures the policy team exists at the top level in Keycloak.
        Creates it if it doesn't exist.
        
        Returns:
            str: The policy team group ID
        """
        try:
            # Check if policy team already exists
            policy_team = self._find_policy_team()
            if policy_team:
                logger.info(f"Policy team already exists with ID: {policy_team['id']}")
                return policy_team['id']
            
            # Create the policy team as a top-level group
            policy_team_payload = {
                "name": POLICY_TEAM_NAME,
                "attributes": {
                    "description": [POLICY_TEAM_DESCRIPTION],
                    "type": ["policy_team"],
                    "created_automatically": ["true"]
                }
            }
            
            policy_team_id = self.keycloak_admin.create_group(payload=policy_team_payload)
            logger.info(f"Policy team created successfully with ID: {policy_team_id}")
            return policy_team_id
            
        except KeycloakPostError as e:
            if e.response_code == 409:
                # Group already exists, try to find it again
                policy_team = self._find_policy_team()
                if policy_team:
                    return policy_team['id']
            logger.error(f"Failed to create policy team: {e}")
            raise
        except Exception as e:
            logger.error(f"Unexpected error creating policy team: {e}")
            raise
    
    def _find_policy_team(self):
        """
        Find the policy team in existing groups.
        
        Returns:
            dict: Policy team group data or None if not found
        """
        try:
            groups = self.keycloak_admin.get_groups()
            for group in groups:
                if group['name'] == POLICY_TEAM_NAME:
                    return group
            return None
        except Exception as e:
            logger.error(f"Error finding policy team: {e}")
            return None
    
    def add_user_to_policy_team(self, user_id):
        """
        Add a user to the policy team.
        
        Args:
            user_id (str): The Keycloak user ID
            
        Returns:
            bool: True if successful, False otherwise
        """
        try:
            policy_team_id = self.ensure_policy_team_exists()
            
            # Check if user is already in the policy team
            if self._is_user_in_policy_team(user_id):
                logger.info(f"User {user_id} is already in the policy team")
                return True
            
            # Add user to policy team
            self.keycloak_admin.group_user_add(user_id=user_id, group_id=policy_team_id)
            logger.info(f"User {user_id} added to policy team successfully")
            return True
            
        except Exception as e:
            logger.error(f"Failed to add user {user_id} to policy team: {e}")
            return False
    
    def remove_user_from_policy_team(self, user_id, force=False):
        """
        Remove a user from the policy team.
        This should be restricted - only allow if force=True or user is no longer admin.
        
        Args:
            user_id (str): The Keycloak user ID
            force (bool): Force removal even if user is still an admin
            
        Returns:
            bool: True if successful, False otherwise
        """
        try:
            if not force and self._is_user_admin(user_id):
                logger.warning(f"Cannot remove user {user_id} from policy team - still has admin privileges")
                return False
            
            policy_team = self._find_policy_team()
            if not policy_team:
                logger.warning("Policy team not found, cannot remove user")
                return False
            
            self.keycloak_admin.group_user_remove(user_id=user_id, group_id=policy_team['id'])
            logger.info(f"User {user_id} removed from policy team")
            return True
            
        except Exception as e:
            logger.error(f"Failed to remove user {user_id} from policy team: {e}")
            return False
    
    def _is_user_in_policy_team(self, user_id):
        """
        Check if a user is already in the policy team.
        
        Args:
            user_id (str): The Keycloak user ID
            
        Returns:
            bool: True if user is in policy team, False otherwise
        """
        try:
            user_groups = self.keycloak_admin.get_user_groups(user_id=user_id)
            for group in user_groups:
                if group['name'] == POLICY_TEAM_NAME:
                    return True
            return False
        except Exception as e:
            logger.error(f"Error checking if user {user_id} is in policy team: {e}")
            return False
    
    def _is_user_admin(self, user_id):
        """
        Check if a user has admin privileges (super_admin or organization_admin).
        
        Args:
            user_id (str): The Keycloak user ID
            
        Returns:
            bool: True if user is an admin, False otherwise
        """
        try:
            user_roles = self.keycloak_admin.get_realm_roles_of_user(user_id)
            admin_roles = {'super_admin', 'organization_admin'}
            user_role_names = {role['name'] for role in user_roles}
            return bool(admin_roles.intersection(user_role_names))
        except Exception as e:
            logger.error(f"Error checking admin status for user {user_id}: {e}")
            return False
    
    def auto_assign_existing_admins(self):
        """
        One-time function to assign all existing super admins and org admins to policy team.
        This can be called as a migration or setup script.
        
        Returns:
            dict: Summary of assignment results
        """
        results = {
            'super_admins_assigned': 0,
            'org_admins_assigned': 0,
            'errors': []
        }
        
        try:
            # Ensure policy team exists
            self.ensure_policy_team_exists()
            
            # Get all users
            all_users = self.keycloak_admin.get_users()
            
            for user in all_users:
                user_id = user['id']
                try:
                    user_roles = self.keycloak_admin.get_realm_roles_of_user(user_id)
                    role_names = {role['name'] for role in user_roles}
                    
                    if 'super_admin' in role_names:
                        if self.add_user_to_policy_team(user_id):
                            results['super_admins_assigned'] += 1
                        else:
                            results['errors'].append(f"Failed to assign super admin {user.get('username', user_id)}")
                    
                    elif 'organization_admin' in role_names:
                        if self.add_user_to_policy_team(user_id):
                            results['org_admins_assigned'] += 1
                        else:
                            results['errors'].append(f"Failed to assign org admin {user.get('username', user_id)}")
                            
                except Exception as e:
                    results['errors'].append(f"Error processing user {user.get('username', user_id)}: {str(e)}")
            
            logger.info(f"Auto-assignment completed: {results}")
            return results
            
        except Exception as e:
            logger.error(f"Error in auto_assign_existing_admins: {e}")
            results['errors'].append(f"General error: {str(e)}")
            return results
    
    def get_policy_team_members(self):
        """
        Get all members of the policy team.
        
        Returns:
            list: List of policy team members
        """
        try:
            policy_team = self._find_policy_team()
            if not policy_team:
                return []
            
            members = self.keycloak_admin.get_group_members(policy_team['id'])
            return members
            
        except Exception as e:
            logger.error(f"Error getting policy team members: {e}")
            return []
    
    def is_policy_team(self, group_id):
        """
        Check if a group ID corresponds to the policy team.
        
        Args:
            group_id (str): The Keycloak group ID to check
            
        Returns:
            bool: True if the group is the policy team, False otherwise
        """
        try:
            policy_team = self._find_policy_team()
            return policy_team and policy_team['id'] == group_id
        except Exception as e:
            logger.error(f"Error checking if group {group_id} is policy team: {e}")
            return False

    def can_remove_from_group(self, user_id, group_id, current_user_id=None):
        """
        Check if a user can be removed from a specific group.
        Prevents removal from policy team unless by super admin and user has no admin privileges.
        
        Args:
            user_id (str): The user to be removed
            group_id (str): The group to remove from
            current_user_id (str): The user performing the action (optional)
            
        Returns:
            dict: {'allowed': bool, 'reason': str}
        """
        try:
            # If it's not the policy team, allow removal
            if not self.is_policy_team(group_id):
                return {'allowed': True, 'reason': 'Not a policy team operation'}
            
            # If it's the policy team, apply protection rules
            if current_user_id:
                # Check if current user is super admin
                current_user_roles = self.keycloak_admin.get_realm_roles_of_user(current_user_id)
                is_super_admin = any(role['name'] == 'super_admin' for role in current_user_roles)
                
                if not is_super_admin:
                    return {
                        'allowed': False, 
                        'reason': 'Only super admins can remove users from the policy team'
                    }
            
            # Check if user still has admin privileges
            if self._is_user_admin(user_id):
                return {
                    'allowed': False,
                    'reason': 'Cannot remove user from policy team - user still has admin privileges'
                }
            
            return {'allowed': True, 'reason': 'User no longer has admin privileges'}
            
        except Exception as e:
            logger.error(f"Error checking removal permissions: {e}")
            return {'allowed': False, 'reason': f'Error checking permissions: {str(e)}'}

# Convenience functions for easy import
def ensure_policy_team_exists():
    """Convenience function to ensure policy team exists"""
    manager = PolicyTeamManager()
    return manager.ensure_policy_team_exists()

def add_user_to_policy_team(user_id):
    """Convenience function to add user to policy team"""
    manager = PolicyTeamManager()
    return manager.add_user_to_policy_team(user_id)

def auto_assign_existing_admins():
    """Convenience function to auto-assign existing admins"""
    manager = PolicyTeamManager()
    return manager.auto_assign_existing_admins()

def can_remove_from_group(user_id, group_id, current_user_id=None):
    """Convenience function to check if user can be removed from group"""
    manager = PolicyTeamManager()
    return manager.can_remove_from_group(user_id, group_id, current_user_id)

def is_policy_team(group_id):
    """Convenience function to check if group is policy team"""
    manager = PolicyTeamManager()
    return manager.is_policy_team(group_id)
