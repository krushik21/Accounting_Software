-- A partly received / delivered order can be closed.
ALTER TYPE "PurchaseOrderStatus" ADD VALUE 'CLOSED';
ALTER TYPE "SalesOrderStatus" ADD VALUE 'CLOSED';
