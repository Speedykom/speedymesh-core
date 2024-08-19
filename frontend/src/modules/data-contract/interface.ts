export interface DataContract {
  name: string;
  description: string;
  check_status: string;
  check_text: string;
  parquet_path: string;
  path: string;
  user_id: string;
}

export type ContractList = {
  status: string;
  data: Array<DataContract>;
};
