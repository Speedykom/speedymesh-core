import React, { Fragment, useEffect, useState, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import getConfig from 'next/config';
import { toast } from 'react-toastify';
import { Badge, Button, Card, Divider, TextInput } from '@tremor/react';
import { useDropzone } from 'react-dropzone';
import { Dialog, Transition } from '@headlessui/react';
import {
  Camera,
  Upload,
  User,
  Mail,
  Phone,
  MapPin,
  Shield,
  CheckCircle,
  XCircle,
  Wifi,
  WifiOff,
  Edit3,
  Save,
  X,
  Lock,
  Eye,
  EyeOff,
  UserCheck,
  Settings,
} from 'lucide-react';
import CryptoJS from 'crypto-js';
import Layout from '@/common/components/Dashboard/Layout';
import {
  useGetUserQuery,
  useChangePasswordMutation,
  useUploadAvatarMutation,
  useGetUserAvatarQuery,
  useModifyUserMutation,
} from '@/modules/user/user';
import { selectCurrentUser } from '@/modules/auth/auth';

export const ProfileSettings = () => {
  const [changePassword, setChangePassword] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const currentUser = useSelector(selectCurrentUser);
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();

  const myId = currentUser?.id || '';
  const { data } = useGetUserQuery(myId);
  const {
    data: avatarData,
    isLoading,
    isError,
  } = useGetUserAvatarQuery(myId, { skip: !myId });

  const [imageUrl, setImageUrl] = useState(avatarData || '/avater.png');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadAvatarMutation] = useUploadAvatarMutation();
  const [changePasswordMutation] = useChangePasswordMutation();
  const [modifyUserMutation] = useModifyUserMutation();
  const {
    control,
    handleSubmit,
    reset,
    getValues,
    formState: { dirtyFields, isDirty },
  } = useForm({
    defaultValues: {
      firstName: '',
      lastName: '',
      phone: '',
      country: '',
      gender: '',
      email: '',
    },
  });

  const triggerPasswordChange = () => {
    setChangePassword(!changePassword);
  };

  const onChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentUser?.id) {
      toast.error(t('user.userUndefined'));
      return;
    }
    if (newPass !== confirmPass) {
      toast.error(t('user.profile.changePassword.passwordsDoNotMatch'), {
        position: 'top-right',
      });
      return;
    }
    try {
      const keyHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_HEX_KEY;
      const ivHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_IVHEX;
      const key = CryptoJS.enc.Hex.parse(keyHex);
      const iv = CryptoJS.enc.Hex.parse(ivHex);

      const encryptedNewPassword = CryptoJS.AES.encrypt(newPass, key, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }).toString();
      await changePasswordMutation({
        id: currentUser.id,
        newPassword: encryptedNewPassword,
        confirmPassword: encryptedNewPassword,
      }).unwrap();
      toast.success(t('user.profile.changePassword.passwordChangeSuccess'), {
        position: 'top-right',
      });
      setChangePassword(false);
      setNewPass('');
      setConfirmPass('');
    } catch (error) {
      toast.error(t('user.profile.changePassword.passwordChangeError'), {
        position: 'top-right',
      });
    }
  };

  useEffect(() => {
    if (!isLoading && !isError && avatarData) {
      setImageUrl(avatarData);
    }
  }, [avatarData, isLoading, isError]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    setSelectedFile(file);
    setImageUrl(URL.createObjectURL(file));
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': ['.jpeg', '.jpg'],
      'image/png': ['.png'],
      'image/gif': ['.gif'],
    },
    maxFiles: 1,
  });

  const handleUpload = async () => {
    if (!selectedFile) {
      toast.info(t('uploadMessages.selectImage'));
      return;
    }
    const formData = new FormData();
    formData.append('uploadedFile', selectedFile);
    try {
      await uploadAvatarMutation({ avatarData: formData, id: myId }).unwrap();
      toast.success(t('uploadMessages.uploadSuccess'));
      setSelectedFile(null);
    } catch (error) {
      toast.error(t('uploadMessages.uploadError'));
    }
  };

  useEffect(() => {
    if (data) {
      reset({
        firstName: data?.firstName || '',
        lastName: data?.lastName || '',
        phone: Array.isArray(data?.attributes?.phone)
          ? data?.attributes?.phone[0] || ''
          : data?.attributes?.phone || '',
        country: Array.isArray(data?.attributes?.country)
          ? data?.attributes?.country[0] || ''
          : data?.attributes?.country || '',
        gender: Array.isArray(data?.attributes?.gender)
          ? data?.attributes?.gender[0] || ''
          : data?.attributes?.gender || '',
        email: data?.email || '',
      });
    }
  }, [data, reset]);

  const saveChanges = async () => {
    if (!isDirty) {
      toast.info(t('user.profile.noChangesMade'), { position: 'top-right' });
      return;
    }

    const updatedValues = getValues();

    const formData = {
      firstName: dirtyFields.firstName
        ? updatedValues.firstName
        : data?.firstName || '',
      lastName: dirtyFields.lastName
        ? updatedValues.lastName
        : data?.lastName || '',
      email: dirtyFields.email ? updatedValues.email : data?.email || '',

      attributes: {
        phone: dirtyFields.phone
          ? updatedValues.phone
          : data?.attributes?.phone || '',
        gender: dirtyFields.gender
          ? updatedValues.gender
          : data?.attributes?.gender || '',
        country: dirtyFields.country
          ? updatedValues.country
          : data?.attributes?.country || '',
      },
    };

    try {
      await modifyUserMutation({ id: myId, userData: formData });
      toast.success(t('user.profile.profileUpdateSuccess'), {
        position: 'top-right',
      });
    } catch (error) {
      toast.error(t('user.profile.profileUpdateError'), {
        position: 'top-right',
      });
    }
  };

  return (
    <div className="min-h-screen  py-8 px-4">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            Profile Settings
          </h1>
          <p className="text-gray-600">
            Manage your account settings and preferences
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1">
            <Card className="bg-white shadow-lg border-0 overflow-hidden">
              <div className="p-6">
                <div className="flex flex-col items-center mb-6">
                  <div
                    {...getRootProps()}
                    className="relative w-32 h-32 mb-4 group cursor-pointer"
                  >
                    <input {...getInputProps()} />
                    <div className="w-full h-full rounded-full overflow-hidden border-4 border-primary-200 hover:border-primary-400 transition-all duration-300">
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt="Profile avatar"
                          className={`object-cover w-full h-full ${isDragActive ? 'opacity-50' : 'opacity-100'}`}
                        />
                      ) : (
                        <div className="w-full h-full bg-primary-100 flex items-center justify-center">
                          <User className="w-12 h-12 text-primary-400" />
                        </div>
                      )}
                    </div>
                    <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 rounded-full flex items-center justify-center transition-all duration-300">
                      <Camera className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    </div>
                    {isDragActive && (
                      <div className="absolute inset-0 flex items-center justify-center bg-primary-500 bg-opacity-75 rounded-full">
                        <p className="text-white text-sm font-medium">
                          Drop here
                        </p>
                      </div>
                    )}
                  </div>

                  <Button
                    onClick={handleUpload}
                    disabled={!selectedFile}
                    className="bg-primary-600 hover:bg-primary-700 text-white border-0 shadow-md hover:shadow-lg transition-all duration-300 disabled:opacity-50"
                    icon={Upload}
                  >
                    {t('user.profile.uploadPicture')}
                  </Button>
                </div>

                <div className="text-center mb-6">
                  <h2 className="text-xl font-bold text-gray-900 mb-1">
                    {data?.firstName} {data?.lastName}
                  </h2>
                  <p className="text-primary-600 font-medium">
                    @{data?.username}
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                    <Mail className="w-5 h-5 text-primary-600" />
                    <div>
                      <p className="text-sm text-gray-500">Email</p>
                      <p className="font-medium text-gray-900">{data?.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                    <Phone className="w-5 h-5 text-primary-600" />
                    <div>
                      <p className="text-sm text-gray-500">Phone</p>
                      <p className="font-medium text-gray-900">
                        {Array.isArray(data?.attributes?.phone)
                          ? data?.attributes?.phone?.[0] || 'Not provided'
                          : data?.attributes?.phone || 'Not provided'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                    <MapPin className="w-5 h-5 text-primary-600" />
                    <div>
                      <p className="text-sm text-gray-500">Country</p>
                      <p className="font-medium text-gray-900">
                        {Array.isArray(data?.attributes?.country)
                          ? data?.attributes?.country[0] || 'Not provided'
                          : data?.attributes?.country || 'Not provided'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6">
                  <div className="flex items-center space-x-2 mb-3">
                    <Shield className="w-5 h-5 text-primary-600" />
                    <span className="text-sm font-medium text-gray-700">
                      Access Roles
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data?.roles?.map((role, index) => (
                      <Badge
                        key={index}
                        color="blue"
                        className="bg-primary-100 text-primary-800 border-primary-200"
                      >
                        {role?.name}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="mt-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Email Status</span>
                    {data?.emailVerified ? (
                      <Badge color="green" icon={CheckCircle}>
                        Verified
                      </Badge>
                    ) : (
                      <Badge color="red" icon={XCircle}>
                        Unverified
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">
                      Account Status
                    </span>
                    {data?.enabled ? (
                      <Badge color="green" icon={Wifi}>
                        Active
                      </Badge>
                    ) : (
                      <Badge color="red" icon={WifiOff}>
                        Inactive
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <Card className="bg-white shadow-lg border-0">
              <div className="p-6">
                <div className="flex items-center space-x-3 mb-6">
                  <UserCheck className="w-6 h-6 text-primary-600" />
                  <h3 className="text-xl font-bold text-gray-900">
                    Profile Information
                  </h3>
                </div>

                <form
                  onSubmit={handleSubmit(saveChanges)}
                  className="space-y-6"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label
                        htmlFor="firstName"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        {t('addUser.firstName')}
                      </label>
                      <Controller
                        name="firstName"
                        control={control}
                        render={({ field }) => (
                          <TextInput
                            {...field}
                            id="firstName"
                            placeholder={t('user.profile.givenNames')}
                            className="border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                            icon={User}
                          />
                        )}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="lastName"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        {t('user.profile.lastName2')}
                      </label>
                      <Controller
                        name="lastName"
                        control={control}
                        render={({ field }) => (
                          <TextInput
                            {...field}
                            id="lastName"
                            placeholder={t('addUser.lastName')}
                            className="border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                            icon={User}
                          />
                        )}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="email"
                      className="block text-sm font-medium text-gray-700 mb-2"
                    >
                      {t('user.email')}
                    </label>
                    <Controller
                      name="email"
                      control={control}
                      rules={{
                        required: true,
                        pattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
                      }}
                      render={({ field }) => (
                        <TextInput
                          {...field}
                          type="email"
                          id="email"
                          placeholder={t('user.email')}
                          className="border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                          icon={Mail}
                        />
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label
                        htmlFor="phone"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Phone Number
                      </label>
                      <Controller
                        name="phone"
                        control={control}
                        render={({ field }) => (
                          <TextInput
                            {...field}
                            id="phone"
                            placeholder="Enter phone number"
                            className="border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                            icon={Phone}
                          />
                        )}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="country"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Country
                      </label>
                      <Controller
                        name="country"
                        control={control}
                        render={({ field }) => (
                          <TextInput
                            {...field}
                            id="country"
                            placeholder="Enter country"
                            className="border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                            icon={MapPin}
                          />
                        )}
                      />
                    </div>
                  </div>

                  <Divider className="border-gray-200" />

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      className="bg-primary-600 hover:bg-primary-700 text-white border-0 shadow-md hover:shadow-lg transition-all duration-300 px-6"
                      icon={Save}
                    >
                      {t('buttons.saveChanges')}
                    </Button>
                  </div>
                </form>
              </div>
            </Card>

            <Card className="bg-white shadow-lg border-0">
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center space-x-3">
                    <Settings className="w-6 h-6 text-primary-600" />
                    <h3 className="text-xl font-bold text-gray-900">
                      Security Settings
                    </h3>
                  </div>
                  <Button
                    onClick={triggerPasswordChange}
                    className="bg-primary-600 hover:bg-primary-700 text-white border-0 shadow-md hover:shadow-lg transition-all duration-300"
                    icon={Edit3}
                  >
                    {t('user.profile.changePassword.changePassword')}
                  </Button>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <Mail className="w-5 h-5 text-gray-600" />
                      <span className="font-medium text-gray-900">Email</span>
                    </div>
                    <span className="text-gray-600">{data?.email}</span>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <User className="w-5 h-5 text-gray-600" />
                      <span className="font-medium text-gray-900">
                        Username
                      </span>
                    </div>
                    <span className="text-gray-600">{data?.username}</span>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-3">
                      <Lock className="w-5 h-5 text-gray-600" />
                      <span className="font-medium text-gray-900">
                        Password
                      </span>
                    </div>
                    <span className="text-gray-600">••••••••••••</span>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>

        <Transition appear show={changePassword} as={Fragment}>
          <Dialog
            as="div"
            className="relative z-50"
            onClose={() => setChangePassword(false)}
          >
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <div className="fixed inset-0 bg-black bg-opacity-50 backdrop-blur-sm" />
            </Transition.Child>

            <div className="fixed inset-0 overflow-y-auto">
              <div className="flex min-h-full items-center justify-center p-4">
                <Transition.Child
                  as={Fragment}
                  enter="ease-out duration-300"
                  enterFrom="opacity-0 scale-95"
                  enterTo="opacity-100 scale-100"
                  leave="ease-in duration-200"
                  leaveFrom="opacity-100 scale-100"
                  leaveTo="opacity-0 scale-95"
                >
                  <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white p-6 shadow-2xl transition-all">
                    <div className="flex items-center justify-between mb-6">
                      <Dialog.Title className="text-xl font-bold text-gray-900 flex items-center space-x-2">
                        <Lock className="w-6 h-6 text-primary-600" />
                        <span>
                          {t('user.profile.changePassword.changePassword')}
                        </span>
                      </Dialog.Title>
                      <button
                        onClick={() => setChangePassword(false)}
                        className="text-gray-400 hover:text-gray-600 transition-colors"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>

                    <form onSubmit={onChangePassword} className="space-y-4">
                      <div>
                        <label
                          htmlFor="newPassword"
                          className="block text-sm font-medium text-gray-700 mb-2"
                        >
                          {t('user.profile.changePassword.newPass')}
                        </label>
                        <div className="relative">
                          <TextInput
                            id="newPassword"
                            type={showNewPassword ? 'text' : 'password'}
                            value={newPass}
                            onChange={(e) => setNewPass(e.currentTarget.value)}
                            placeholder={t(
                              'user.profile.changePassword.newPass'
                            )}
                            className="pr-10 border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            {showNewPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="confirmPassword"
                          className="block text-sm font-medium text-gray-700 mb-2"
                        >
                          {t('user.profile.changePassword.confirmPass')}
                        </label>
                        <div className="relative">
                          <TextInput
                            id="confirmPassword"
                            type={showConfirmPassword ? 'text' : 'password'}
                            value={confirmPass}
                            onChange={(e) =>
                              setConfirmPass(e.currentTarget.value)
                            }
                            placeholder={t(
                              'user.profile.changePassword.confirmPass'
                            )}
                            className="pr-10 border-gray-300 focus:border-primary-500 focus:ring-primary-500"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowConfirmPassword(!showConfirmPassword)
                            }
                            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex justify-end space-x-3 pt-4">
                        <Button
                          type="button"
                          onClick={() => setChangePassword(false)}
                          className="bg-gray-200 hover:bg-gray-300 text-gray-700 border-0"
                        >
                          {t('buttons.cancel')}
                        </Button>
                        <Button
                          type="submit"
                          className="bg-primary-600 hover:bg-primary-700 text-white border-0 shadow-md hover:shadow-lg transition-all duration-300"
                          icon={Save}
                        >
                          {t('buttons.saveChanges')}
                        </Button>
                      </div>
                    </form>
                  </Dialog.Panel>
                </Transition.Child>
              </div>
            </div>
          </Dialog>
        </Transition>
      </div>
    </div>
  );
};
export default function ProfileLayout() {
  return (
    <Layout>
      <ProfileSettings />
    </Layout>
  );
}
