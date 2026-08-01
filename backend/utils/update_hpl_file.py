import logging
import xml.etree.ElementTree as ET

logger = logging.getLogger(__name__)

def update_hpl_file_password(xml_content, encryptedPassword):
    root = ET.fromstring(xml_content)
    for transform in root.findall('transform'):
        passwordElement = transform.find("httpPassword")
        if passwordElement is not None:  
            passwordElement.text = encryptedPassword
    return ET.tostring(root, encoding="unicode")  


def update_hpl_file_data(xml_content, dataElements, period, orgUnitLevel):
    root = ET.fromstring(xml_content)
    dataElements_str = ";".join(dataElements)
    found = False
    for transform in root.findall('transform'):
        if found:
            break
        data = transform.find("data")
        if data is not None:  
            for line in data.findall('line'):
                item = line.find("item")
                if item is not None and item.text:
                    logger.debug("Updating HPL data source item")
                    if all(sub in item.text for sub in ["dx", "pe", "ou:LEVEL-"]):
                        updated_url = (
                                        item.text
                                        .replace("<data_elements_id>", dataElements_str)
                                        .replace("<period_type>", period)
                                        .replace("<orgUnitLevel>", orgUnitLevel)
                                    )
                        item.text = updated_url
                        logger.debug("Updated HPL data source item")
                        found = True
                        break 
    return ET.tostring(root, encoding="unicode")


def update_cohis_pipeline_template(xml_content, cohis_token, cohis_datasets):
    """Update COHIS pipeline template with token and dataset parameters"""
    import xml.etree.ElementTree as ET
    
    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        raise ValueError(f"Invalid XML content: {e}")
    
    # Update pipeline parameters
    parameters = root.find('info/parameters')
    if parameters is not None:
        for param in parameters.findall('parameter'):
            name_elem = param.find('name')
            if name_elem is not None:
                if name_elem.text == 'COHIS_TOKEN':
                    default_value = param.find('default_value')
                    if default_value is not None:
                        default_value.text = cohis_token
                elif name_elem.text == 'COHIS_DATASET':
                    default_value = param.find('default_value')
                    if default_value is not None:
                        # For multiple datasets, join them with semicolon or use the first one
                        if isinstance(cohis_datasets, list):
                            if len(cohis_datasets) == 1:
                                default_value.text = cohis_datasets[0]
                            else:
                                default_value.text = ";".join(cohis_datasets)
                        else:
                            default_value.text = cohis_datasets
    
    return ET.tostring(root, encoding="unicode")
