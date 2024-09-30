import axios from 'axios';
import getConfig from 'next/config';
import secureLocalStorage from 'react-secure-storage';

const tokens = secureLocalStorage.getItem('tokens') as {
  accessToken: string;
  refreshToken: string;
};

const { publicRuntimeConfig } = getConfig();

const DataContractQueries = {
  fetchDataContracts: async function () {
    const response = await axios.get(
      `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/datacontract/list`,
      {
        headers: {
          Authorization: `Bearer ${tokens.accessToken}`,
        },
      }
    );
    return response.data;
  },
};

export { DataContractQueries };
