import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RequestContext } from '../auth/auth.service.js';
import { selectedCompany } from '../common/company-context.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { CustomersService } from '../customers/customers.service.js';
import { HsnService } from '../items/hsn.service.js';
import { ItemsService } from '../items/items.service.js';
import { ListsSettingsService } from '../masters/lists-settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { DEMO_ITEMS, DEMO_RATE } from './demo-items.js';
import { demoParties } from './demo-parties.js';

type GroupType = 'CUSTOMER_GROUP' | 'SUPPLIER_GROUP' | 'TERRITORY';

/** Testing help: adds demo parties and items the same way typing them in would. Off unless DEMO_DATA=true. */
@Injectable()
export class DemoService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly lists: ListsSettingsService,
    private readonly customers: CustomersService,
    private readonly suppliers: SuppliersService,
    private readonly hsn: HsnService,
    private readonly items: ItemsService,
  ) {}

  /** Never in production, whatever DEMO_DATA says. */
  enabled(): boolean {
    return this.config.get('DEMO_DATA') === 'true' && this.config.get('NODE_ENV') !== 'production';
  }

  async add(actorId: string, ctx: RequestContext) {
    if (!this.enabled()) {
      throw new AppError(ErrorCode.NOT_FOUND, 'Demo data is switched off', HttpStatus.NOT_FOUND);
    }
    const company = await selectedCompany(this.prisma);
    if (!company?.accountingReadyAt) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'The company is not ready in accounting yet',
        HttpStatus.CONFLICT,
      );
    }
    const group = async (type: GroupType, name: string) => {
      const found = await this.prisma.masterListEntry.findFirst({
        where: { companyId: company.id, listType: type, isActive: true },
      });
      return (found ?? (await this.lists.create(actorId, type, { name }, ctx))).id;
    };
    const customerGroupId = await group('CUSTOMER_GROUP', 'Retail Buyers');
    const territoryId = await group('TERRITORY', 'Local');
    const supplierGroupId = await group('SUPPLIER_GROUP', 'Fabric Mills');

    const where = { companyId: company.id };
    const haveCustomers = new Set(
      (await this.prisma.customer.findMany({ where, select: { name: true } })).map((r) => r.name),
    );
    const haveSuppliers = new Set(
      (await this.prisma.supplier.findMany({ where, select: { name: true } })).map((r) => r.name),
    );
    const { customers, suppliers } = demoParties(company.abbreviation);
    const newCustomers = customers.filter((c) => !haveCustomers.has(c.name));
    const newSuppliers = suppliers.filter((s) => !haveSuppliers.has(s.name));

    for (const c of newCustomers) {
      await this.customers.create(actorId, { ...c, customerGroupId, territoryId }, ctx);
    }
    for (const s of newSuppliers) {
      await this.suppliers.create(actorId, { ...s, supplierGroupId }, ctx);
    }
    const items = await this.addItems(actorId, company.id, ctx);
    return { customers: newCustomers.length, suppliers: newSuppliers.length, items };
  }

  /** Items use the units and item groups the company setup brought over; HSN codes are shared. */
  private async addItems(actorId: string, companyId: string, ctx: RequestContext) {
    const have = new Set(
      (await this.prisma.item.findMany({ where: { companyId }, select: { itemName: true } })).map(
        (r) => r.itemName,
      ),
    );
    const wanted = DEMO_ITEMS.filter((i) => !have.has(i.itemName));
    for (const item of wanted) {
      const entry = async (listType: 'UOM' | 'ITEM_GROUP', name: string) => {
        const found = await this.prisma.masterListEntry.findFirst({
          where: { companyId, listType, name, isActive: true },
        });
        if (!found) {
          throw new AppError(
            ErrorCode.CONFLICT_STATE,
            `Demo items need "${name}", which is not in this company's lists`,
            HttpStatus.CONFLICT,
          );
        }
        return found.id;
      };
      const { itemName, standardBuyingRate, standardSellingRate } = item;
      await this.items.create(
        actorId,
        {
          itemName,
          itemType: 'GOODS',
          itemGroupId: await entry('ITEM_GROUP', item.group),
          stockUomId: await entry('UOM', item.unit),
          hsnCodeId: await this.hsnId(actorId, item.hsn, ctx),
          standardBuyingRate,
          standardSellingRate,
        },
        ctx,
      );
    }
    return wanted.length;
  }

  /** The code if it is already there (its own rates are left alone), else added at 5%. */
  private async hsnId(actorId: string, code: string, ctx: RequestContext) {
    const found = await this.prisma.hsnCode.findFirst({
      where: { code },
      include: { _count: { select: { rates: true } } },
    });
    if (!found) return (await this.hsn.create(actorId, { code, rates: [DEMO_RATE] })).id;
    if (!found._count.rates) await this.hsn.addRate(actorId, found.id, DEMO_RATE, ctx);
    return found.id;
  }
}
