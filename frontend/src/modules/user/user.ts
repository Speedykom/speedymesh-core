import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  ResetPasswordRequest,
  ResetRequest,
  SerialUser,
  User,
  UserResponse,
  Users,
  UserTeamsResponse,
} from './interface';
interface DisableResponse {
  message: string;
}
interface EnableResponse {
  message: string;
}
interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface ChangePasswordResponse {
  message: string;
}
interface DeletePermanentlyResponse {
  message: string;
}
export const userApi = createApi({
  reducerPath: 'userApi',
  baseQuery,
  tagTypes: ['User', 'UserRoles'],
  endpoints: (builder) => ({
    getUsers: builder.query<Users, void>({
      query: () => 'account/users',
      providesTags: ['User'],
    }),
    getUser: builder.query<User, string>({
      query: (id) => `account/user/${id}`,
      providesTags: (result, error, id) => [{ type: 'User', id }],
    }),
    getUserRoles: builder.query<any, void>({
      query: () => 'auth/roles',
      providesTags: ['UserRoles'],
    }),
    disableUser: builder.mutation<DisableResponse, string>({
      query: (id) => ({
        url: `account/user/${id}/disable`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'User', id }],
    }),
    deleteUserPermanently: builder.mutation<DeletePermanentlyResponse, string>({
      query: (id) => ({
        url: `account/user/${id}/delete-permanently`,
        method: 'DELETE',
      }),
      invalidatesTags: ['User'],
    }),
    enableUser: builder.mutation<EnableResponse, string>({
      query: (id) => ({
        url: `account/user/${id}/enable`,
        method: 'DELETE',
      }),
      invalidatesTags: (result, error, id) => [{ type: 'User', id }],
    }),
    addUser: builder.mutation<UserResponse, SerialUser>({
      query: (body) => ({
        url: 'account/user',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['User'],
    }),
    modifyUser: builder.mutation<UserResponse, { id: string; userData: any }>({
      query: ({ id, userData }) => ({
        url: `account/user/${id}/update`,
        method: 'PUT',
        body: JSON.stringify(userData),
        headers: {
          'Content-Type': 'application/json',
        },
      }),
      onQueryStarted: async (arg, { dispatch, queryFulfilled }) => {
        const patchResult = dispatch(
          userApi.util.updateQueryData('getUser', arg.id, (draft) => {
            Object.assign(draft, arg.userData);
          })
        );
        try {
          await queryFulfilled;
          dispatch(userApi.util.invalidateTags([{ type: 'User', id: arg.id }]));
        } catch {
          patchResult.undo();
        }
      },
    }),
    resetPassword: builder.mutation<{ message: string }, ResetRequest>({
      query: (body) => ({
        url: '/auth/request-verify',
        method: 'POST',
        body,
      }),
    }),
    verifyResetToken: builder.mutation<{ valid: boolean }, { token: string }>({
      query: (body) => ({
        url: '/auth/request-verify',
        method: 'PATCH',
        body,
      }),
    }),
    confirmResetPassword: builder.mutation<
      { message: string },
      ResetPasswordRequest
    >({
      query: (body) => ({
        url: 'auth/password',
        method: 'POST',
        body,
      }),
    }),
    changePassword: builder.mutation<
      ChangePasswordResponse,
      ChangePasswordRequest
    >({
      query: ({ currentPassword, newPassword, confirmPassword }) => ({
        url: `auth/password`,
        method: 'PUT',
        body: {
          currentPassword,
          newPassword,
          confirmPassword,
        },
      }),
    }),
    uploadAvatar: builder.mutation<any, { id: string; avatarData: FormData }>({
      query: ({ id, avatarData }) => ({
        url: `account/user/${id}/avatar`,
        method: 'POST',
        body: avatarData,
      }),
      invalidatesTags: ['User'],
    }),

    getUserAvatar: builder.query<string, string>({
      query: (id) => ({
        url: `account/user/${id}/avatar`,
        responseHandler: async (response: Response) =>
          new Promise(async (resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(await response.blob());
          }),
        validateStatus(res: Response) {
          return res.ok && res.status !== 202;
        },
      }),
      providesTags: (result, error, id) => [{ type: 'User', id }],
    }),
    getCurrentUserTeams: builder.query<UserTeamsResponse, void>({
      query: () => `/current-user-teams/`,
    }),
    sendEmailOtp: builder.mutation<
      { message: string },
      { userId: string; newEmail: string; name?: string }
    >({
      query: (body) => ({
        url: 'auth/email/send-otp',
        method: 'POST',
        body,
      }),
    }),
    verifyEmailOtp: builder.mutation<
      { message: string },
      { userId: string; otp: string }
    >({
      query: (body) => ({
        url: 'auth/email/verify-otp',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['User'],
    }),
  }),
});

export const {
  useGetUsersQuery,
  useGetUserQuery,
  useGetUserRolesQuery,
  useDisableUserMutation,
  useDeleteUserPermanentlyMutation,
  useEnableUserMutation,
  useAddUserMutation,
  useResetPasswordMutation,
  useVerifyResetTokenMutation,
  useConfirmResetPasswordMutation,
  useModifyUserMutation,
  useChangePasswordMutation,
  useUploadAvatarMutation,
  useGetUserAvatarQuery,
  useGetCurrentUserTeamsQuery,
  useSendEmailOtpMutation,
  useVerifyEmailOtpMutation,
} = userApi;
