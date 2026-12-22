'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { messagesOf, onInvalidSubmit } from '@/lib/form-errors';
import { allowAlphanumericUpperOnly } from '@/lib/input-sanitizers';
import { compareMoney, parseMoney } from '@/lib/money';
import { ApiClientError } from '@/services/api/api-error';
import { useCreateItem, useHsnCodes, useItemAttributes, useUpdateItem } from '../hooks/useItems';
import { itemFormSchema, type ItemFormValues } from '../schemas/items.schema';
import type { Item, ItemType, ItemUnitInput } from '../types/items.types';
import { formatRateBand } from './hsnRates';
import { ItemUnitsSection } from './ItemUnitsSection';
import { ItemVariantsSection } from './ItemVariantsSection';

const BLANK: ItemFormValues = {
  itemCode: '',
  itemName: '',
  description: '',
  itemType: '' as ItemType,
  itemGroupId: '',
  stockUomId: '',
  hsnCodeId: '',
  canBuy: true,
  itcBlocked: false,
  canSell: true,
  standardSellingRate: '',
  standardBuyingRate: '',
  trackLots: false,
  hasVariants: false,
  attributeIds: [],
  units: [],
};

function defaultsFor(item: Item | null): ItemFormValues {
  if (!item) return BLANK;
  return {
    itemCode: item.itemCode,
    itemName: item.itemName,
    description: item.description ?? '',
    itemType: item.itemType,
    itemGroupId: item.itemGroup.id,
    stockUomId: item.stockUom?.id ?? '',
    hsnCodeId: item.hsnCode.id,
    canBuy: item.canBuy,
    itcBlocked: item.itcBlocked,
    canSell: item.canSell,
    standardSellingRate: item.standardSellingRate !== null ? String(item.standardSellingRate) : '',
    standardBuyingRate: item.standardBuyingRate !== null ? String(item.standardBuyingRate) : '',
    trackLots: item.trackLots,
    hasVariants: item.hasVariants,
    attributeIds: item.hasVariants ? item.attributes.map((a) => a.attributeId) : [],
    units: item.units
      .filter((u) => u.uomId !== item.stockUom.id)
      .map((u) => ({
        uomId: u.uomId,
        conversionFactor: u.conversionFactor !== null ? String(u.conversionFactor) : '',
        isVariable: u.isVariable,
      })),
  };
}

/**
 * Create / edit form for an item. Mount it with a key per item (key={item?.id ?? 'new'}) so the
 * form starts fresh each time it opens.
 */
export function ItemFormDrawer({
  editing,
  onClose,
}: {
  editing: Item | null;
  onClose: () => void;
}) {
  const { data: itemGroups } = useMasterList('ITEM_GROUP');
  const { data: uoms } = useMasterList('UOM');
  const { data: hsnCodes } = useHsnCodes();
  const createMutation = useCreateItem();
  const updateMutation = useUpdateItem();

  const {
    register,
    handleSubmit,
    watch,
    control,
    setValue,
    formState: { errors, isDirty, isSubmitted },
  } = useForm<ItemFormValues>({
    // react-hook-form drops DISABLED controls from the submitted values; locked fields of an
    // item already used in transactions are therefore filled back in from the saved item.
    resolver: (values, context, options) => {
      const e = editing;
      const locked: Partial<ItemFormValues> = e
        ? {
            ...(e.isUsed
              ? { itemType: e.itemType, stockUomId: e.stockUom.id, trackLots: e.trackLots }
              : {}),
            ...(e.isUsed || e.variantCount > 0 ? { hasVariants: e.hasVariants } : {}),
            itemCode: e.itemCode,
          }
        : {};
      const defined = Object.fromEntries(
        Object.entries(values).filter(([, v]) => v !== undefined),
      ) as ItemFormValues;
      return zodResolver(itemFormSchema)({ ...locked, ...defined }, context, options);
    },
    defaultValues: defaultsFor(editing),
  });

  const { data: attributes } = useItemAttributes();

  // eslint-disable-next-line react-hooks/incompatible-library
  const selectedItemType = watch('itemType');
  const selectedHsnId = watch('hsnCodeId');
  const hasVariants = watch('hasVariants');
  const attributeIds = watch('attributeIds');
  const stockUomId = watch('stockUomId');
  const sellingRate = watch('standardSellingRate');
  const buyingRate = watch('standardBuyingRate');

  const activeGroups = (itemGroups ?? []).filter((g) => g.isActive);
  const activeUoms = (uoms ?? []).filter((u) => u.isActive);
  const activeAttributes = (attributes ?? []).filter((a) => a.isActive);
  const matchingHsns = (hsnCodes ?? []).filter((h) => h.isActive && h.kind === selectedItemType);
  const selectedHsn = matchingHsns.find((h) => h.id === selectedHsnId);

  const typeLocked = Boolean(editing?.isUsed);
  // Variant options can change only on a main item that has no variant yet.
  const attributesLocked = Boolean(editing && (editing.isUsed || editing.variantCount > 0));
  const isVariantItem = editing?.kind === 'VARIANT';
  const lowMargin =
    parseMoney(sellingRate ?? '') !== null &&
    parseMoney(buyingRate ?? '') !== null &&
    compareMoney(parseMoney(sellingRate ?? '')!, parseMoney(buyingRate ?? '')!) < 0;

  const onSubmit = (values: ItemFormValues) => {
    const sellingRateNum = parseMoney(values.standardSellingRate ?? '');
    const buyingRateNum = parseMoney(values.standardBuyingRate ?? '');
    const isGoods = values.itemType === 'GOODS';
    const units: ItemUnitInput[] = isGoods
      ? values.units.map((u) => ({
          uomId: u.uomId,
          conversionFactor:
            u.isVariable || u.conversionFactor === '' ? undefined : Number(u.conversionFactor),
          isVariable: u.isVariable,
        }))
      : [];

    if (editing) {
      updateMutation.mutate(
        {
          id: editing.id,
          input: {
            itemName: values.itemName,
            description: values.description?.trim() || undefined,
            itemGroupId: values.itemGroupId,
            hsnCodeId: values.hsnCodeId,
            canBuy: values.canBuy,
            itcBlocked: values.itcBlocked,
            canSell: values.canSell,
            standardSellingRate: sellingRateNum,
            standardBuyingRate: buyingRateNum,
            ...(isVariantItem ? {} : { units }),
            ...(editing.isUsed
              ? {}
              : {
                  itemType: values.itemType,
                  stockUomId: isGoods ? values.stockUomId : undefined,
                  trackLots: isGoods ? values.trackLots : false,
                }),
            ...(!attributesLocked && values.hasVariants
              ? { attributeIds: values.attributeIds }
              : {}),
          },
        },
        { onSuccess: () => onClose() },
      );
      return;
    }

    createMutation.mutate(
      {
        itemCode: values.itemCode.trim() || undefined,
        itemName: values.itemName,
        description: values.description?.trim() || undefined,
        itemType: values.itemType,
        itemGroupId: values.itemGroupId,
        stockUomId: isGoods ? values.stockUomId : undefined,
        hsnCodeId: values.hsnCodeId,
        canBuy: values.canBuy,
        itcBlocked: values.itcBlocked,
        canSell: values.canSell,
        standardSellingRate: sellingRateNum,
        standardBuyingRate: buyingRateNum,
        trackLots: isGoods ? values.trackLots : false,
        attributeIds: values.hasVariants ? values.attributeIds : undefined,
        units: units.length ? units : undefined,
      },
      { onSuccess: () => onClose() },
    );
  };

  const modalError =
    createMutation.error instanceof ApiClientError
      ? createMutation.error
      : updateMutation.error instanceof ApiClientError
        ? updateMutation.error
        : null;

  return (
    <Drawer
      open
      onClose={onClose}
      isDirty={isDirty}
      size="xl"
      title={editing ? `Edit ${editing.itemName}` : 'Create Item'}
      description={
        editing?.isUsed
          ? 'This item is used in transactions, so its type, unit and lot tracking are locked.'
          : undefined
      }
    >
      <DrawerForm
        onSubmit={handleSubmit(onSubmit, onInvalidSubmit)}
        body={
          <>
            <ErrorBanner error={modalError} />

            <div className="grid gap-3 sm:grid-cols-3">
              <FormField
                label="Item Code"
                htmlFor="itemCode"
                description={editing ? 'Cannot be changed' : 'Blank = auto (ITEM-0001)'}
                error={errors.itemCode?.message}
              >
                <Input
                  id="itemCode"
                  placeholder="SHIRT-CTN"
                  maxLength={40}
                  className="font-mono uppercase"
                  readOnly={Boolean(editing)}
                  onInput={(e) => {
                    allowAlphanumericUpperOnly(e);
                  }}
                  {...register('itemCode')}
                />
              </FormField>
              <FormField
                label="Item Name"
                htmlFor="itemName"
                required
                error={errors.itemName?.message}
                className="sm:col-span-2"
              >
                <Input id="itemName" placeholder="40s Cotton Yarn" {...register('itemName')} />
              </FormField>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Type" htmlFor="itemType" required error={errors.itemType?.message}>
                <Select
                  id="itemType"
                  disabled={typeLocked}
                  {...register('itemType', {
                    onChange: () => {
                      setValue('hsnCodeId', '', { shouldDirty: true });
                      setValue('stockUomId', '');
                      setValue('trackLots', false);
                      setValue('hasVariants', false);
                      setValue('attributeIds', []);
                    },
                  })}
                >
                  <option value="">Select type</option>
                  <option value="GOODS">Goods</option>
                  <option value="SERVICE">Service</option>
                </Select>
              </FormField>

              <FormField
                label="Item Group"
                htmlFor="itemGroupId"
                required
                error={errors.itemGroupId?.message}
              >
                <Select id="itemGroupId" {...register('itemGroupId')}>
                  <option value="">Select group</option>
                  {activeGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField
                label="Stock UOM"
                htmlFor="stockUomId"
                required={selectedItemType === 'GOODS'}
                error={errors.stockUomId?.message}
              >
                <Select
                  id="stockUomId"
                  disabled={selectedItemType === 'SERVICE' || typeLocked}
                  {...register('stockUomId')}
                >
                  <option value="">
                    {selectedItemType === 'SERVICE' ? 'Nos (Auto)' : 'Select UOM'}
                  </option>
                  {activeUoms.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField
              label={selectedItemType === 'SERVICE' ? 'SAC Code' : 'HSN Code'}
              htmlFor="hsnCodeId"
              required
              description={
                selectedHsn
                  ? `GST today: ${
                      (selectedHsn.ratesToday ?? []).map(formatRateBand).join('  |  ') ||
                      'no rate set — add one in HSN / SAC'
                    }`
                  : selectedItemType
                    ? 'Only active codes of the matching kind are listed'
                    : 'Select the item type first'
              }
              error={errors.hsnCodeId?.message}
            >
              <Select id="hsnCodeId" disabled={!selectedItemType} {...register('hsnCodeId')}>
                <option value="">Select code</option>
                {matchingHsns.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.code}
                    {h.description ? ` – ${h.description.slice(0, 60)}` : ''}
                  </option>
                ))}
              </Select>
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Buying Rate (₹, before GST)"
                htmlFor="standardBuyingRate"
                error={errors.standardBuyingRate?.message}
              >
                <Input
                  id="standardBuyingRate"
                  inputMode="decimal"
                  placeholder="0.00"
                  {...register('standardBuyingRate')}
                />
              </FormField>
              <FormField
                label="Selling Rate (₹, before GST)"
                htmlFor="standardSellingRate"
                description={lowMargin ? undefined : 'Used to pick the GST price band'}
                error={
                  errors.standardSellingRate?.message ??
                  (lowMargin
                    ? 'Selling rate is below buying rate — you will sell at a loss'
                    : undefined)
                }
              >
                <Input
                  id="standardSellingRate"
                  inputMode="decimal"
                  placeholder="0.00"
                  {...register('standardSellingRate')}
                />
              </FormField>
            </div>

            <FormField
              label="Description"
              htmlFor="description"
              error={errors.description?.message}
            >
              <Textarea
                id="description"
                placeholder="Optional item specifications (composition, GSM, width…)"
                {...register('description')}
              />
            </FormField>

            <div className="flex flex-wrap gap-5 pt-1 text-sm text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox {...register('canBuy')} />
                <span>Can Buy</span>
              </label>
              <label
                className="flex cursor-pointer items-center gap-2"
                title="Section 17(5): GST paid on purchases of this item cannot be claimed as input tax credit (e.g. food, club fees, motor cars, personal use)"
              >
                <Checkbox {...register('itcBlocked')} />
                <span>Input tax credit blocked</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox {...register('canSell')} />
                <span>Can Sell</span>
              </label>
              {selectedItemType === 'GOODS' ? (
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox disabled={typeLocked} {...register('trackLots')} />
                  <span>Track Lots / Rolls</span>
                </label>
              ) : null}
            </div>
            {errors.canSell?.message ? (
              <p role="alert" className="text-xs font-medium text-red-600">
                {errors.canSell.message}
              </p>
            ) : null}

            {selectedItemType === 'GOODS' && !isVariantItem ? (
              <ItemUnitsSection
                control={control}
                register={register}
                errors={errors}
                uoms={activeUoms}
                stockUomId={stockUomId ?? ''}
              />
            ) : null}
            {selectedItemType === 'GOODS' && !isVariantItem ? (
              <ItemVariantsSection
                register={register}
                errors={errors}
                setValue={setValue}
                hasVariants={hasVariants}
                attributeIds={attributeIds}
                attributes={activeAttributes}
                locked={attributesLocked}
              />
            ) : null}
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel={editing ? 'Save Item' : 'Create Item'}
            isSubmitting={createMutation.isPending || updateMutation.isPending}
            problems={isSubmitted ? messagesOf(errors) : []}
          />
        }
      />
    </Drawer>
  );
}
