import xml.etree.ElementTree as ET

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
                    print(f"Item text before: {item.text}")
                    if all(sub in item.text for sub in ["dx", "pe", "ou:LEVEL-"]):
                        updated_url = (
                                        item.text
                                        .replace("<data_elements_id>", dataElements_str)
                                        .replace("<period_type>", period)
                                        .replace("<orgUnitLevel>", orgUnitLevel)
                                    )
                        item.text = updated_url
                        print(f"Item text after: {item.text}")
                        found = True
                        break 
    return ET.tostring(root, encoding="unicode")  
