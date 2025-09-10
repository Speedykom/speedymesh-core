package com.example.mapper;

import org.jboss.logging.Logger;
import org.keycloak.models.ClientSessionContext;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.ProtocolMapperModel;
import org.keycloak.models.UserSessionModel;
import org.keycloak.protocol.oidc.mappers.*;
import org.keycloak.provider.ProviderConfigProperty;
import org.keycloak.representations.IDToken;
import jakarta.ws.rs.core.MultivaluedMap;
import org.keycloak.models.UserModel;
import org.keycloak.models.GroupModel;
import org.keycloak.protocol.ProtocolMapperUtils;


import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;


public class CustomGroupMapper extends AbstractOIDCProtocolMapper
        implements OIDCAccessTokenMapper, OIDCIDTokenMapper, UserInfoTokenMapper {

    private static final Logger logger = Logger.getLogger(CustomGroupMapper.class);
    public static final String PROVIDER_ID = "custom-group-mapper";
    private static final List<ProviderConfigProperty> configProperties = new ArrayList<>();

    static {
        OIDCAttributeMapperHelper.addTokenClaimNameConfig(configProperties);
        OIDCAttributeMapperHelper.addIncludeInTokensConfig(configProperties, CustomGroupMapper.class);
/*
        configProperties.add(makeBooleanProp("include.id", "Include Group ID", "true"));
        configProperties.add(makeBooleanProp("include.name", "Include Group Name", "false"));
        configProperties.add(makeBooleanProp("include.parentId", "Include Parent ID", "false"));
        configProperties.add(makeBooleanProp("include.attributes", "Include Attributes", "false"));
*/    }

    private static ProviderConfigProperty makeBooleanProp(String name, String label, String defaultValue) {
        ProviderConfigProperty prop = new ProviderConfigProperty();
        prop.setName(name);
        prop.setLabel(label);
        prop.setType(ProviderConfigProperty.BOOLEAN_TYPE);
        prop.setDefaultValue(defaultValue); 
        prop.setHelpText("Whether to include " + label.toLowerCase() + " in the token claim.");
        return prop;
    }


    @Override
    protected void setClaim(IDToken token, ProtocolMapperModel mappingModel,
            UserSessionModel userSession, KeycloakSession keycloakSession,
            ClientSessionContext clientSessionCtx) {
        UserModel user = userSession.getUser();

        String claimName = mappingModel.getConfig().get(OIDCAttributeMapperHelper.TOKEN_CLAIM_NAME);

        boolean includeId = Boolean.parseBoolean(mappingModel.getConfig().getOrDefault("include.id", "false"));
        boolean includeName = Boolean.parseBoolean(mappingModel.getConfig().getOrDefault("include.name", "false"));
        boolean includeParentId = Boolean.parseBoolean(mappingModel.getConfig().getOrDefault("include.parentId", "false"));
        boolean includeAttributes = Boolean.parseBoolean(mappingModel.getConfig().getOrDefault("include.attributes", "false"));

        List<Object> groups = user.getGroupsStream()
                .map(g -> {return g.getId();
                    /*logger.info("Mapping group: " + g.getName());
                    var groupMap = new java.util.HashMap<String, Object>();
                    if (includeId) groupMap.put("id", g.getId());
                    if (includeName) groupMap.put("name", g.getName());
                    if (includeParentId && g.getParentId() != null) groupMap.put("parentId", g.getParentId());
                    if (includeAttributes) groupMap.put("attributes", g.getAttributes());
                    return groupMap;*/
                })
                .collect(Collectors.toList());

        token.getOtherClaims().put(claimName, groups);
    }

    
    @Override
    public List<ProviderConfigProperty> getConfigProperties() {
        return configProperties;
    }

    @Override
    public String getHelpText() {
        return "Adds custom group information to the token. (name, id)";
    }

    @Override
    public String getDisplayCategory() {
        return "Token mapper";
    }

    @Override
    public String getDisplayType() {
        return "Custom Group Mapper";
    }

    @Override
    public String getId() {
        return PROVIDER_ID;
    }
}
