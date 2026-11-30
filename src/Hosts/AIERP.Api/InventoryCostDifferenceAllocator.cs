using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class InventoryCostDifferenceAllocator
{
    internal static async Task<ConsumedCostDifferenceAllocation> AllocateAsync(TenantDbContext db, Guid tenantId,
        InventoryTransaction receiptMovement, DateOnly invoiceDate, decimal differenceBase, CancellationToken ct)
    {
        var futureIssueReversal = await db.InventoryTransactions.AsNoTracking().AnyAsync(reversal => reversal.TenantId == tenantId
            && reversal.StockItemId == receiptMovement.StockItemId && reversal.EntryDate > invoiceDate && reversal.ReversalOfId.HasValue
            && db.InventoryTransactions.AsNoTracking().Any(original => original.TenantId == tenantId && original.Id == reversal.ReversalOfId.Value
                && original.StockItemId == receiptMovement.StockItemId && original.Direction == InventoryDirection.Issue && original.EntryDate <= invoiceDate), ct);
        if (futureIssueReversal)
            return ConsumedCostDifferenceAllocation.Failed("Fatura tarihinden sonraki bir ters hareket önceki stok tüketimini geri alıyor; bu tarihe güvenli maliyet dağıtımı yapılamadı.");

        var movements = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId
                && x.StockItemId == receiptMovement.StockItemId && x.EntryDate <= invoiceDate)
            .OrderBy(x => x.EntryDate).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id).ToListAsync(ct);
        var balance = 0m;
        var pool = 0m;
        var consumed = 0m;
        var receiptSeen = false;
        var balancesByWarehouse = new Dictionary<Guid, decimal>();
        var allocatedByIssue = new Dictionary<Guid, (decimal Quantity, decimal Amount)>();
        var byId = movements.ToDictionary(x => x.Id);
        void AdjustWarehouseBalance(Guid warehouseId, decimal delta)
        {
            balancesByWarehouse[warehouseId] = balancesByWarehouse.GetValueOrDefault(warehouseId) + delta;
        }
        foreach (var movement in movements)
        {
            if (!receiptSeen && movement.Id != receiptMovement.Id)
            {
                var delta = movement.Direction == InventoryDirection.Receipt ? movement.Quantity : -movement.Quantity;
                balance += delta;
                AdjustWarehouseBalance(movement.WarehouseId, delta);
                if (balancesByWarehouse[movement.WarehouseId] < 0m)
                    return ConsumedCostDifferenceAllocation.Failed("Mal kabul öncesi bir depoda negatif stok var; maliyet farkı güvenilir biçimde dağıtılamadı.");
                continue;
            }
            if (movement.Id == receiptMovement.Id)
            {
                if (movement.Direction != InventoryDirection.Receipt || balance < 0m)
                    return ConsumedCostDifferenceAllocation.Failed("Mal kabul öncesi stok bakiyesi negatif; maliyet farkı güvenilir biçimde dağıtılamadı.");
                balance += movement.Quantity;
                AdjustWarehouseBalance(movement.WarehouseId, movement.Quantity);
                pool = differenceBase;
                receiptSeen = true;
                continue;
            }

            if (movement.ReversalOfId is { } reversalOfId)
            {
                if (movement.Direction != InventoryDirection.Receipt || !byId.TryGetValue(reversalOfId, out var original)
                    || original.Direction != InventoryDirection.Issue || movement.Quantity > original.Quantity || movement.WarehouseId != original.WarehouseId)
                    return ConsumedCostDifferenceAllocation.Failed("Mal kabulden sonraki ters hareketler mevcut ağırlıklı ortalama akışında güvenle dağıtılamıyor; hareketleri inceleyin.");
                var restoredAmount = !allocatedByIssue.TryGetValue(original.Id, out var originalAllocation) || originalAllocation.Quantity == 0m ? 0m
                    : originalAllocation.Amount * movement.Quantity / originalAllocation.Quantity;
                balance += movement.Quantity;
                AdjustWarehouseBalance(movement.WarehouseId, movement.Quantity);
                pool += restoredAmount;
                consumed -= restoredAmount;
                continue;
            }

            if (movement.Direction == InventoryDirection.Receipt)
            {
                balance += movement.Quantity;
                AdjustWarehouseBalance(movement.WarehouseId, movement.Quantity);
                continue;
            }
            if (balance <= 0m || movement.Quantity > balance)
                return ConsumedCostDifferenceAllocation.Failed("Mal kabulden sonraki stok hareketlerinde negatif bakiye var; maliyet farkı dağıtılmadı.");
            var allocated = pool * movement.Quantity / balance;
            pool -= allocated;
            consumed += allocated;
            allocatedByIssue[movement.Id] = (movement.Quantity, allocated);
            if (balancesByWarehouse.GetValueOrDefault(movement.WarehouseId) < movement.Quantity)
                return ConsumedCostDifferenceAllocation.Failed("Fatura tarihine kadar bir depoda negatif stok oluşuyor; maliyet farkı depo bazında güvenle dağıtılamadı.");
            balance -= movement.Quantity;
            AdjustWarehouseBalance(movement.WarehouseId, -movement.Quantity);
        }

        if (!receiptSeen || balance < 0m)
            return ConsumedCostDifferenceAllocation.Failed("Mal kabul hareketi bulunamadı veya fatura tarihindeki stok bakiyesi geçersiz.");
        if (balancesByWarehouse.Values.Any(quantity => quantity < 0m))
            return ConsumedCostDifferenceAllocation.Failed("Fatura tarihinde bir veya daha fazla depoda negatif stok var; maliyet farkı depo bazında güvenle dağıtılamadı.");
        var consumedRounded = decimal.Round(consumed, 2, MidpointRounding.AwayFromZero);
        var remainingAmount = differenceBase - consumedRounded;
        var positiveWarehouseBalances = balancesByWarehouse.Where(x => x.Value > 0m).OrderBy(x => x.Key).ToArray();
        var remainingByWarehouse = new List<WarehouseCostDifferenceAllocation>(positiveWarehouseBalances.Length);
        var allocatedAmount = 0m;
        for (var index = 0; index < positiveWarehouseBalances.Length; index++)
        {
            var warehouseBalance = positiveWarehouseBalances[index];
            var amount = index == positiveWarehouseBalances.Length - 1
                ? remainingAmount - allocatedAmount
                : decimal.Round(remainingAmount * warehouseBalance.Value / balance, 2, MidpointRounding.AwayFromZero);
            allocatedAmount += amount;
            remainingByWarehouse.Add(new WarehouseCostDifferenceAllocation(warehouseBalance.Key, warehouseBalance.Value, amount));
        }
        if (remainingAmount != 0m && remainingByWarehouse.Count == 0)
            return ConsumedCostDifferenceAllocation.Failed("Elde kalan maliyet farkı depo stokuna dağıtılamadı; stok ve fatura tarihlerini inceleyin.");
        return new ConsumedCostDifferenceAllocation(consumedRounded, remainingAmount, remainingByWarehouse, null);
    }
}

internal sealed record WarehouseCostDifferenceAllocation(Guid WarehouseId, decimal Quantity, decimal AmountBase);
internal sealed record ConsumedCostDifferenceAllocation(decimal ConsumedAmountBase, decimal RemainingAmountBase,
    IReadOnlyList<WarehouseCostDifferenceAllocation> RemainingByWarehouse, string? Error)
{
    public static ConsumedCostDifferenceAllocation Failed(string error) => new(0m, 0m, [], error);
}
