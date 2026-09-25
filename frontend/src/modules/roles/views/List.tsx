import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Text,
} from '@tremor/react';
import Input from '@/common/components/ui/Input/Input';
import MediaQuery from 'react-responsive';
import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Role } from '../interface';
import { useGetRolesQuery, useUpdateRoleMutation } from '../role';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';

export const RoleList = () => {
  const { t } = useTranslation();
  const { data, refetch } = useGetRolesQuery();
  const [updateRole, { isLoading }] = useUpdateRoleMutation();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const [roleData, setRoleData] = useState<any>(null);
  const [updatedRole, setUpdatedRole] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm();

  const onSubmit = (role: Role) => {
    role.id = id;
    setUpdateError(null);
    updateRole(role)
      .unwrap()
      .then(() => {
        setOpen(false);
        setUpdatedRole(role.name);
        refetch();
        reset();
      })
      .catch((error: any) => {
        setUpdateError(error?.data?.message ?? t('roles.errorMessage'));
      });
  };

  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('roles.title')}</h2>
          <p className="my-2 text-gray-600">{t('roles.subtitle')}</p>
        </div>
      </nav>
      <div>
        <Card className="bg-white">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>{t('roles.colName')}</TableHeaderCell>
                <MediaQuery minWidth={1090}>
                  <TableHeaderCell className="">
                    {t('roles.colDescription')}
                  </TableHeaderCell>
                </MediaQuery>
                <MediaQuery minWidth={1420}>
                  <TableHeaderCell className="">
                    {t('roles.colComposite')}
                  </TableHeaderCell>
                </MediaQuery>
                <MediaQuery minWidth={1620}>
                  <TableHeaderCell className="">
                    {t('roles.colClientRole')}
                  </TableHeaderCell>
                </MediaQuery>
                <TableHeaderCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {(data || []).map((item, index) => (
                <TableRow key={index}>
                  <TableCell>
                    <Text className="font-sans">{item.name}</Text>
                  </TableCell>
                  <MediaQuery minWidth={1090}>
                    <TableCell className="">
                      <Text>{item.description}</Text>
                    </TableCell>
                  </MediaQuery>
                  <MediaQuery minWidth={1420}>
                    <TableCell className="">
                      <Status
                        status={item.composite ? 'active' : 'inactive'}
                        label={item.composite ? 'True' : 'False'}
                      />{' '}
                    </TableCell>
                  </MediaQuery>
                  <MediaQuery minWidth={1620}>
                    <TableCell className="">
                      <Status
                        status={item.clientRole ? 'active' : 'inactive'}
                        label={item.clientRole ? 'True' : 'False'}
                      />{' '}
                    </TableCell>
                  </MediaQuery>
                  <TableCell>
                    <div className="flex space-x-2 justify-end">
                      <Button
                        onClick={() => {
                          setId(item.name);
                          setRoleData(item);
                          setUpdateError(null);
                          setOpen(true);
                        }}
                      >
                        {t('roles.edit')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
      <Transition appear show={open} as={Fragment}>
        <Dialog
          as="div"
          className="relative z-[10000]"
          onClose={() => {
            setOpen(false);
            setUpdateError(null);
          }}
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
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-gray-100 p-6 text-left align-middle shadow-xl transition-all">
                  <Dialog.Title
                    as="h3"
                    className="text-lg font-medium leading-6 text-gray-900"
                  >
                    {t('roles.updateRole')}
                  </Dialog.Title>
                  <div className="mt-5 flex-auto px-4 py-10 pt-0">
                    <form
                      onSubmit={handleSubmit((data: any) => onSubmit(data))}
                    >
                      {updateError && (
                        <InlineAlert
                          variant="error"
                          message={updateError}
                          onDismiss={() => setUpdateError(null)}
                          className="mb-3"
                        />
                      )}
                      <div className="relative w-full mb-3">
                        <label
                          className="block text-blueGray-600 text-xs font-bold mb-2"
                          htmlFor="name"
                        >
                          {t('roles.colName')}
                        </label>
                        <Input
                          defaultValue={roleData?.name}
                          {...register('name', {
                            required: true,
                          })}
                          placeholder={t('roles.namePlaceholder')}
                          type="text"
                          error={
                            errors.name ? 'role name is required' : undefined
                          }
                        />
                        {errors.name && (
                          <span className="text-sm text-red-600">
                            {t('roles.nameRequired')}
                          </span>
                        )}
                      </div>
                      <div className="relative w-full mb-3">
                        <label
                          className="block text-blueGray-600 text-xs font-bold mb-2"
                          htmlFor="descriptiond"
                        >
                          {t('roles.colDescription')}
                        </label>
                        <Input
                          defaultValue={roleData?.description}
                          {...register('description', {
                            required: true,
                          })}
                          placeholder={t('roles.descriptionPlaceholder')}
                          type="text"
                          error={
                            errors.description
                              ? 'provide role description'
                              : undefined
                          }
                        />
                        {errors.description && (
                          <span className="text-sm text-red-600">
                            {t('roles.descriptionRequired')}
                          </span>
                        )}
                      </div>
                      <div className="mt-16 flex justify-end space-x-2">
                        <Button
                          type="button"
                          variant="neutral"
                          onClick={() => {
                            reset(['name', 'description']);
                            setUpdateError(null);
                            setOpen(false);
                          }}
                        >
                          {t('buttons.cancel')}
                        </Button>
                        <Button loading={isLoading} type="submit">
                          {t('buttons.saveChanges')}
                        </Button>
                      </div>
                    </form>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
      {updatedRole && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('roles.successTitle')}
          message={t('roles.successMessage')}
          detail={updatedRole}
          confirmLabel={t('buttons.close')}
          onClose={() => setUpdatedRole(null)}
        />
      )}
    </div>
  );
};
