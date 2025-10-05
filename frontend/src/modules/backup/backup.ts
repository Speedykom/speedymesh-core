import { createApi } from '@reduxjs/toolkit/query/react';
import {
  DagDetails,
  DagDetailsResponse,
  DagRunsResponse,
  DagRunTasksResponse,
  DagRunTasksRequest,
  BackupFilesResponse,
  DagRunCreateRequest,
} from '../backup/interface';
import { baseQuery } from '@/common/redux/api';

export const backupApi = createApi({
  reducerPath: 'backupApi',
  baseQuery,
  tagTypes: ['backup'],
  endpoints: (builder) => ({
    // List of all backups (DAGs)
    getBackups: builder.query<DagDetailsResponse, string>({
      query: (query) => `/backup/${query ? `?query=${query}` : ''}`,
      providesTags: ['backup'],
    }),

    // Retrieve details of a specific backup (DAG)
    getBackupDetails: builder.query<DagDetails, string>({
      query: (dag_id) => `/backup/${dag_id}`,
      providesTags: ['backup'],
    }),

    // Toggle the status of a backup (DAG) - Enable/Disable
    toggleBackupStatus: builder.mutation<void, string>({
      query: (dag_id) => ({
        url: `/backup/${dag_id}/`,
        method: 'PUT',
      }),
      invalidatesTags: ['backup'],
    }),

    // List dag runs of a specific backup (DAG)
    getDagRuns: builder.query<DagRunsResponse, string>({
      query: (dag_id) => `/backup/${dag_id}/dagRuns`,
      providesTags: ['backup'],
    }),

    // Create a dag run (Trigger the DAG to run)
    createDagRun: builder.mutation<void, DagRunCreateRequest>({
      query: ({ dag_id, backup_date }) => ({
        url: `/backup/${dag_id}/dagRuns`,
        method: 'POST',
        body: backup_date ? { backup_date } : {},
      }),
      invalidatesTags: ['backup'],
    }),

    // List available backup files for a given service/dag
    getBackupFiles: builder.query<BackupFilesResponse, void>({
      query: () => `/backup/files`,
      providesTags: ['backup'],
    }),

    // Retrieve tasks of a specific dag run
    getDagRunTasks: builder.query<DagRunTasksResponse, DagRunTasksRequest>({
      query: ({ dag_id, dag_run_id }) =>
        `/backup/${dag_id}/dagRuns/${dag_run_id}/taskInstances`,
    }),

    // Fetch task log for a specific task in a dag run
    getTaskLog: builder.query<
      { log: string },
      { dag_id: string; task_id: string; dag_run_id: string }
    >({
      query: ({ dag_id, dag_run_id, task_id }) =>
        `/backup/${dag_id}/dagRuns/${dag_run_id}/taskInstances/${task_id}/logs`,
    }),
  }),
});

export const {
  useGetBackupsQuery,
  useGetBackupDetailsQuery,
  useToggleBackupStatusMutation,
  useGetDagRunsQuery,
  useCreateDagRunMutation,
  useGetBackupFilesQuery,
  useGetDagRunTasksQuery,
  useGetTaskLogQuery,
} = backupApi;
