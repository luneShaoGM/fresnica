import type Realm from 'realm';
import {
  ORDER_CACHE_AGE_MS,
  orderCacheKey,
  type CachedOrders,
  type OrderCache,
  type OrderCachePartition,
} from '../../../capabilities/markets/orderCache';
import { ORDER_CACHE_ENTITY } from './schemas';

type Row = OrderCachePartition & { id: string; savedAt: Date; version: number; offersJson: string };
const VERSION = 1;
const MAX_PARTITIONS = 16;
const MAX_PAYLOAD_LENGTH = 1_600_000;

export class RealmOrderCache implements OrderCache {
  constructor(private readonly realm: Realm) {}

  read(partition: OrderCachePartition): unknown {
    const id = orderCacheKey(partition);
    const row = this.realm.objectForPrimaryKey<Row>(ORDER_CACHE_ENTITY, id);
    if (!row || row.version !== VERSION || row.id !== id || row.networkId !== partition.networkId ||
      row.accountId !== partition.accountId || row.accountAddress !== partition.accountAddress ||
      row.offersJson.length > MAX_PAYLOAD_LENGTH)
      return undefined;
    try {
      return { savedAt: row.savedAt.getTime(), offers: JSON.parse(row.offersJson) as unknown };
    } catch {
      return undefined;
    }
  }

  replace(partition: OrderCachePartition, snapshot: CachedOrders): void {
    const id = orderCacheKey(partition);
    const offersJson = JSON.stringify(snapshot.offers);
    if (offersJson.length > MAX_PAYLOAD_LENGTH) return;
    const savedAt = new Date(snapshot.savedAt);
    this.realm.write(() => {
      const old = this.realm.objectForPrimaryKey<Row>(ORDER_CACHE_ENTITY, id);
      if (old && old.savedAt > savedAt) return;
      this.realm.create<Row>(ORDER_CACHE_ENTITY, {
        id, ...partition, savedAt, version: VERSION, offersJson,
      }, true);
      const rows = this.realm.objects<Row>(ORDER_CACHE_ENTITY);
      this.realm.delete(rows.filtered('savedAt <= $0 OR savedAt > $1',
        new Date(snapshot.savedAt - ORDER_CACHE_AGE_MS), savedAt));
      this.realm.delete(rows.sorted('savedAt', true).slice(MAX_PARTITIONS));
    });
  }
}
