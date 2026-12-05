using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using AIERP.Api;
using AIERP.Api.IntegrationTests;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

/// <summary>
/// "Stok kartı görüntüleme" standard (inventory-stock-card, Kayıt kartı kalıbı): the read-only card that Stok Kartları' Aç
/// opens with <c>{{sayfa.parametre.id}}</c>; Düzenle goes on to the form (inventory-stock-create) with the same id. The checks
/// run the definition against the live operation catalog: every read is scoped to the opened card through a required
/// parameter, every bound field and column exists in its operation's result, and the only write is the movement window.
/// </summary>
public sealed class InventoryStockCardStandardTests
{
    private const string Key = "inventory-stock-card";

    [Fact]
    public void Images_tab_update_brings_older_copies_along()
    {
        var standard = SystemPageStandards.All[Key];
        var current = JsonNode.Parse(standard.DefinitionJson)!;
        var old = JsonNode.Parse(SystemPageStandards.Restrict(standard, 3))!.AsObject();
        var update = Assert.Single(standard.Updates, x => x.Id == "v4-resimler");
        JsonObject OldProps(string id) => (JsonObject)old["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == id)["props"]!;
        OldProps("kartOzeti").Remove("stockImageHeader");
        OldProps("sekmeler")["tabs"] = update.Set.Single(x => x.Prop == "tabs").From[0]!.DeepClone();
        // Restrict keeps what the tabs require, so the older copy drops the new block by hand.
        var list = old["components"]!.AsArray();
        list.Remove(list.OfType<JsonObject>().Single(x => (string)x["id"]! == "resimler"));
        Assert.True(SystemPageUpdates.TryApply(update, current, old));
        Assert.Equal("stockImages", (string)old["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "resimler")["type"]!);
        Assert.True((bool)OldProps("kartOzeti")["stockImageHeader"]!);
        Assert.True(TenantCustomPageSchema.Validate(old.ToJsonString(), out var error), error);
        Assert.False(SystemPageUpdates.TryApply(update, current, old));
    }

    [Fact]
    public void Header_is_a_preview_record_card_reached_by_navigation_only()
    {
        var standard = SystemPageStandards.All[Key];
        Assert.Equal((5, "preview", "Stok kartı görüntüleme", "Stok & Depo"), (standard.Version, standard.Stage, standard.Title, standard.Module));
        Assert.Equal("record", (string)Definition()["template"]!["name"]!);
        Assert.True(TenantCustomPageSchema.Validate(standard.DefinitionJson, out var error), error);
        Assert.All(standard.Items, x => Assert.True(x.Since <= standard.Version && x.Label.Length is > 0 and <= 80, x.Key));
        // Opened from the list (Aç / Kartı aç), never a menu row of its own.
        Assert.DoesNotContain(Key, StandardMenuEndpoints.PageKeys);
        Assert.Contains(Key, StandardMenuEndpoints.NavigablePageKeys);
    }

    [Fact]
    public void Every_read_is_scoped_to_the_opened_card_through_a_required_parameter()
    {
        Assert.Equal("{{sayfa.parametre.id}}", Binding("kart", "id"));
        // The two warehouse reads serve the movement window (warehouse lookup and its locations); everything else is the card.
        string[] unscoped = ["depolar", "konumlar", "projeListesi"];
        foreach (var query in Queries().Where(x => (string)x["kind"]! == "read" && !unscoped.Contains((string)x["id"]!)))
        {
            var operation = Operation(query);
            var scoped = Parameters(query).Where(x => x.Binding is "{{kart.rows[0].id}}" or "{{sayfa.parametre.id}}").ToArray();
            var parameter = Assert.Single(scoped);
            // Required: an empty id keeps the read from being sent, so an unopened card never reads every card's data.
            Assert.True(operation.Parameters.Single(x => x.Name == parameter.Name).Required, $"{query["id"]}.{parameter.Name}");
        }
        Assert.Equal("{{hareketDeposu.value}}", Binding("konumlar", "warehouseId"));
        Assert.True(ErpOperationCatalog.TryGet("depo.konumlari", out var locations));
        Assert.True(locations.Parameters.Single(x => x.Name == "warehouseId").Required);
    }

    [Fact]
    public void Card_is_read_only_and_the_movement_window_is_the_only_write()
    {
        var writes = Queries().Where(x => (string)x["kind"]! != "read").ToArray();
        var write = Assert.Single(writes);
        Assert.Equal(("hareketEkle", "stok.hareket.ekle", "manual"), ((string)write["id"]!, (string)write["operation"]!, (string)write["runOn"]!));
        Assert.Equal("hareketEkle", (string)Props("hareketPenceresi")["saveQuery"]!);
        // Outside the window every input is a read-only display of the card record.
        var dialogInputs = Strings(Props("hareketFormu")["inputs"]).Append("sonHareketSayisi").ToHashSet(StringComparer.Ordinal);
        var shown = Components().Where(x => (string)x["type"]! == "input" && !dialogInputs.Contains((string)x["id"]!)).ToArray();
        Assert.Equal(20, shown.Length);
        Assert.All(shown, x => Assert.True((bool?)x["props"]!["readOnly"] == true, (string)x["id"]!));
        var bar = Props("komutlar");
        Assert.Equal(new[] { "new", "open", "save", "delete", "filter", "print", "export" }, Strings(bar["hiddenCommands"]));
        foreach (var card in Components().Where(x => (string)x["type"]! == "formCard" && (string?)x["props"]!["slot"] == "section"))
            Assert.Equal("{{kart.rows[0].id}}", (string)card["props"]!["recordKey"]!);
    }

    [Fact]
    public void Displayed_fields_and_columns_exist_in_their_operations()
    {
        var card = Columns("stok.kart.getir");
        foreach (var input in Components().Where(x => (string)x["type"]! == "input" && (bool?)x["props"]!["readOnly"] == true))
        {
            var match = Regex.Match((string)input["props"]!["defaultValue"]!, @"^\{\{kart\.rows\[0\]\.([A-Za-z]+)\}\}$");
            Assert.True(match.Success, (string)input["id"]!);
            Assert.Contains(match.Groups[1].Value, card);
        }
        foreach (var table in Components().Where(x => (string)x["type"]! == "dataTable"))
        {
            var props = table["props"]!;
            var columns = Columns(Operation(Query((string)props["query"]!)).Name);
            var used = Strings(props["columns"]).Concat(Pairs(props["columnUnits"]).SelectMany(x => new[] { x.Key, x.Value }))
                .Concat(props["totals"] is JsonArray ? Strings(props["totals"]) : []);
            Assert.All(used, code => Assert.True(columns.Contains(code), $"{table["id"]}: {code}"));
        }
        // The indicators read the card's total balance row (stok.bakiye.kart, flattened "balance.*").
        var balance = Columns("stok.bakiye.kart");
        foreach (var id in new[] { "depoBakiyesiGostergesi", "kullanilabilirGostergesi", "rezerveGostergesi", "stokDegeriGostergesi" })
        {
            var props = Props(id);
            Assert.Equal(("metric", "above"), ((string)Component(id)["type"]!, (string)props["slot"]!));
            Assert.Equal("bakiye.rows[0].balance.stockItemId != null", (string)props["visibleWhen"]!);
            foreach (Match path in Regex.Matches((string)props["value"]!, @"\{\{bakiye\.rows\[0\]\.([A-Za-z.]+)\}\}"))
                Assert.Contains(path.Groups[1].Value, balance);
        }
        Assert.Contains("balance.stockItemId", balance);
    }

    [Fact]
    public void Tabs_hold_only_record_blocks_and_the_summary_reads_five_movements()
    {
        var blockSlots = new Dictionary<string, string> { ["formCard"] = "section", ["dataTable"] = "lines", ["text"] = "note", ["stockImages"] = "images" };
        var tabs = Strings(Props("sekmeler")["tabs"]);
        Assert.Equal(new[] { "Özet", "Depo durumu", "Hareketler", "Lot / seri", "Birimler ve fiyatlar", "Özel alanlar", "Resimler" }, tabs.Select(x => x.Split('=')[0]));
        foreach (var id in tabs.SelectMany(x => x.Split('=')[1].Split(',')))
        {
            // A record tab draws only section / lines / note blocks; anything else listed there would be silently dropped.
            var component = Component(id);
            Assert.True(blockSlots.TryGetValue((string)component["type"]!, out var slot) && slot == (string?)component["props"]!["slot"], id);
        }
        // Özet's movement list is its own fixed-size read, so the Hareketler tab's paging never changes it.
        Assert.Equal("{{sonHareketSayisi.value}}", Binding("sonHareketler", "pageSize"));
        Assert.Equal(("5", true), ((string)Props("sonHareketSayisi")["defaultValue"]!, (bool)Props("sonHareketSayisi")["hidden"]!));
        Assert.Equal(5, (int)Props("sonHareketTablosu")["limit"]!);
        Assert.Equal(("{{hareketTablosu.sayfa}}", "{{hareketTablosu.sayfaBoyutu}}"), (Binding("hareketler", "page"), Binding("hareketler", "pageSize")));
        Assert.Equal(("{{lotTablosu.sayfa}}", "{{lotTablosu.sayfaBoyutu}}"), (Binding("lotSeri", "page"), Binding("lotSeri", "pageSize")));
        Assert.Equal("stok.kart.lotSeriBakiyeleri", (string)Query("lotSeri")["operation"]!);
        Assert.True((bool)Props("kartOzeti")["stockImageHeader"]!);
        Assert.Equal("stockImages", (string)Component("resimler")["type"]!);
    }

    [Fact]
    public void Duzenle_opens_the_form_with_the_id_the_form_reads()
    {
        var header = Props("kartOzeti");
        Assert.Equal(new[] { "duzenleDugmesi", "hareketGirDugmesi" }, Strings(header["buttons"]));
        var edit = Props("duzenleDugmesi");
        Assert.Equal(("page", "@inventory-stock-create", "sameTab"), ((string)edit["actionType"]!, (string)edit["pageCode"]!, (string)edit["target"]!));
        var param = Assert.Single(Strings(edit["params"]));
        var name = param.Split('=')[0];
        Assert.Equal("{{kart.rows[0].id}}", param[(name.Length + 1)..]);
        // The form standard reads its card from the same page parameter; the list's Düzenle (form) and the detail panel's
        // "Kartı aç" (this view) pass it under the same name too.
        var form = JsonNode.Parse(SystemPageStandards.All["inventory-stock-create"].DefinitionJson)!["queries"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "kart");
        Assert.Equal($"{{{{sayfa.parametre.{name}}}}}", (string)form["parameters"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["name"]! == "id")["binding"]!);
        var list = JsonNode.Parse(SystemPageStandards.All["inventory-stock"].DefinitionJson)!["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "komutlar")["props"]!;
        Assert.Equal(("@inventory-stock-create", $"{name}={{{{liste.seciliSatir.stockItem.id}}}}"), ((string)list["openPageCode"]!, Strings(list["openParams"]).Single()));
        var cardOpen = JsonNode.Parse(SystemPageStandards.All["inventory-stock"].DefinitionJson)!["components"]!.AsArray().OfType<JsonObject>()
            .SelectMany(x => x["children"]?.AsArray().OfType<JsonObject>() ?? []).Single(x => (string)x["id"]! == "detayKartiAc")["props"]!;
        Assert.Equal(("@" + Key, $"{name}={{{{liste.seciliSatir.stockItem.id}}}}"), ((string)cardOpen["pageCode"]!, Strings(cardOpen["params"]).Single()));
        Assert.All(new[] { "duzenleDugmesi", "hareketGirDugmesi", "hareketlerEkrani" }, id => Assert.Equal("kart.rows[0].id != null", (string)Props(id)["visibleWhen"]!));
    }

    [Fact]
    public void Movement_window_binds_every_required_parameter_and_refreshes_the_card_reads()
    {
        Assert.True(ErpOperationCatalog.TryGet("stok.hareket.ekle", out var add));
        var bound = Parameters(Query("hareketEkle")).ToDictionary(x => x.Name, x => x.Binding);
        Assert.All(add.Parameters.Where(x => x.Required), x => Assert.True(bound.ContainsKey(x.Name), x.Name));
        Assert.All(bound.Keys, name => Assert.Contains(add.Parameters, x => x.Name == name));
        // The warehouse comes from the window's own lookup (the card has no warehouse filter), the card from the record.
        Assert.Equal(("{{hareketDeposu.value}}", "{{kart.rows[0].id}}"), (bound["warehouseId"], bound["stockItemId"]));
        Assert.Equal((true, "depolar", "satir.isActive == true"), ((bool)Props("hareketDeposu")["required"]!, (string)Props("hareketDeposu")["optionsQuery"]!, (string)Props("hareketDeposu")["optionsWhen"]!));
        // Every input the window binds is in the window.
        var windowInputs = Strings(Props("hareketFormu")["inputs"]).Append("hareketTakipIzgarasi").ToHashSet(StringComparer.Ordinal);
        Assert.All(bound.Values, binding => Assert.Contains(Regex.Match(binding, @"^\{\{([A-Za-z]+)\.").Groups[1].Value, windowInputs.Append("kart")));
        // After a save, the balance, warehouse, movement and lot reads show the new movement.
        var refresh = Strings(Props("hareketPenceresi")["refreshQueries"]);
        var balanceReads = Queries().Where(x => (string)x["operation"]! is "stok.bakiye.kart" or "stok.kart.depoBakiyeleri" or "stok.hareket.gecmisi" or "stok.kart.lotSeriBakiyeleri")
            .Select(x => (string)x["id"]!);
        Assert.Equal(balanceReads.Order(StringComparer.Ordinal), refresh.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Movement_tables_show_the_source_document_and_the_balance_after_and_v2_brings_older_copies_along()
    {
        var history = Props("hareketTablosu");
        Assert.Equal(new[] { "entryDate", "documentLabel", "direction", "isReversal", "displayQuantity", "balanceAfter", "warehouseCode",
            "storageLocationCode", "trackingText", "unitCostBase", "description" }, Strings(history["columns"]));
        var recent = Props("sonHareketTablosu");
        Assert.Equal(new[] { "entryDate", "documentLabel", "warehouseName", "direction", "displayQuantity", "balanceAfter", "unitCostBase" },
            Strings(recent["columns"]));
        foreach (var props in new[] { history, recent })
        {
            var labels = Pairs(props["columnLabels"]).ToDictionary(x => x.Key, x => x.Value);
            Assert.Equal(("Belge", "Bakiye"), (labels["documentLabel"], labels["balanceAfter"]));
            // The balance is in the card's base unit (the quantity column keeps the entered unit).
            var units = Pairs(props["columnUnits"]).ToDictionary(x => x.Key, x => x.Value);
            Assert.Equal(("baseUnitCode", "displayUnitCode"), (units["balanceAfter"], units["displayQuantity"]));
            Assert.Contains("balanceAfter=number", Strings(props["columnFormats"]));
        }
        // A firm copy of version 1 gets the new columns once.
        var standard = SystemPageStandards.All[Key];
        var update = Assert.Single(standard.Updates, x => x.Id == "v2-belge-bakiye");
        var current = JsonNode.Parse(standard.DefinitionJson)!;
        var copy = JsonNode.Parse(SystemPageStandards.Restrict(standard, 1))!.AsObject();
        JsonObject CopyProps(string id) => (JsonObject)copy["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == id)["props"]!;
        foreach (var set in update.Set) CopyProps(set.Component)[set.Prop] = set.From[0]!.DeepClone();
        Assert.DoesNotContain("balanceAfter", Strings(CopyProps("hareketTablosu")["columns"]));
        Assert.True(SystemPageUpdates.TryApply(update, current, copy));
        Assert.Equal(Strings(history["columns"]), Strings(CopyProps("hareketTablosu")["columns"]));
        Assert.Equal(Strings(recent["columnUnits"]), Strings(CopyProps("sonHareketTablosu")["columnUnits"]));
        Assert.False(SystemPageUpdates.TryApply(update, current, copy));
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var error), error);
    }

    [Fact]
    public void Source_document_links_update_older_standard_copies()
    {
        var standard = SystemPageStandards.All[Key];
        var current = JsonNode.Parse(standard.DefinitionJson)!;
        var old = JsonNode.Parse(SystemPageStandards.Restrict(standard, 2))!.AsObject();
        var update = Assert.Single(standard.Updates, x => x.Id == "v3-belge");
        JsonObject Props(string id) => (JsonObject)old["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == id)["props"]!;
        // Restrict drops whole items, not props: the older copies have no cellLinks yet.
        Props("hareketTablosu").Remove("cellLinks");
        Props("sonHareketTablosu").Remove("cellLinks");
        Assert.True(SystemPageUpdates.TryApply(update, current, old));
        Assert.Equal("[\"documentLabel=documentType,documentId\"]", Props("hareketTablosu")["cellLinks"]!.ToJsonString());
        Assert.Equal("[\"documentLabel=documentType,documentId\"]", Props("sonHareketTablosu")["cellLinks"]!.ToJsonString());
        Assert.True(TenantCustomPageSchema.Validate(old.ToJsonString(), out var error), error);
        Assert.False(SystemPageUpdates.TryApply(update, current, old));
    }

    [Fact]
    public async Task Movement_history_returns_the_source_document_and_a_paged_running_balance()
    {
        var tenantA = ErpOperationCatalogTests.TenantA;
        var tenantB = ErpOperationCatalogTests.TenantB;
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, platform =>
        {
            var other = new Tenant { Id = tenantB, Name = "Tenant B", Slug = "tenant-b", IsActive = true };
            platform.Tenants.Add(other);
            platform.TenantDatabaseCatalog.Add(new TenantDatabaseCatalogEntry
            {
                TenantId = tenantB, Tenant = other, DatabaseName = $"AIERPTenant_{tenantB:N}", State = TenantDatabaseProvisioningState.Ready
            });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenantB, UserId = ErpOperationCatalogTests.Admin, Role = "TenantAdmin" });
        });
        var item = new StockItem { TenantId = tenantA, Code = "STK-1", Name = "Vida", UnitCode = "ADET", IsActive = true };
        var main = new Warehouse { TenantId = tenantA, Code = "A", Name = "Ana depo", IsActive = true };
        var side = new Warehouse { TenantId = tenantA, Code = "B", Name = "Yan depo", IsActive = true };
        var transfer = new InventoryTransfer { TenantId = tenantA, Code = "TR-0001", FromWarehouseId = main.Id, ToWarehouseId = side.Id, TransferDate = new DateOnly(2026, 11, 2) };
        var delivery = new SalesDelivery { TenantId = tenantA, Code = "SI-0007", WarehouseId = main.Id, DeliveryDate = new DateOnly(2026, 11, 3) };
        var deliveryLine = new SalesDeliveryLine { TenantId = tenantA, DeliveryId = delivery.Id, StockItemId = item.Id, StockCode = "STK-1", StockName = "Vida", Quantity = 3 };
        var at = new DateTimeOffset(2026, 11, 1, 8, 0, 0, TimeSpan.Zero);
        InventoryTransaction Movement(Guid tenant, Warehouse warehouse, int day, InventoryDirection direction, decimal quantity, int minute) => new()
        {
            TenantId = tenant, WarehouseId = warehouse.Id, StockItemId = item.Id, EntryDate = new DateOnly(2026, 11, day), Direction = direction,
            Quantity = quantity, Description = $"Hareket {day}-{minute}", CreatedAt = at.AddMinutes(minute)
        };
        // Chronological balances (all warehouses): 10, 15, 10, 7, 9.5. The transfer's two legs share a date (CreatedAt orders them).
        var opening = Movement(tenantA, main, 1, InventoryDirection.Receipt, 10, 0);
        var transferIn = Movement(tenantA, side, 2, InventoryDirection.Receipt, 5, 1);
        transferIn.InventoryTransferId = transfer.Id;
        var transferOut = Movement(tenantA, main, 2, InventoryDirection.Issue, 5, 2);
        transferOut.InventoryTransferId = transfer.Id;
        var shipped = Movement(tenantA, main, 3, InventoryDirection.Issue, 3, 3);
        shipped.SalesDeliveryLineId = deliveryLine.Id;
        var manual = Movement(tenantA, side, 4, InventoryDirection.Receipt, 2.5m, 4);
        // Another firm's row on the same card id never reaches the balance.
        var foreign = Movement(tenantB, main, 2, InventoryDirection.Receipt, 1000, 5);
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.Tenants.AddRange(new Tenant { Id = tenantA, Name = "A", Slug = "tenant-a" }, new Tenant { Id = tenantB, Name = "B", Slug = "tenant-b" });
            db.StockItems.Add(item);
            db.Warehouses.AddRange(main, side);
            db.InventoryTransfers.Add(transfer);
            db.SalesDeliveries.Add(delivery);
            db.SalesDeliveryLines.Add(deliveryLine);
            db.InventoryTransactions.AddRange(manual, shipped, opening, foreign, transferOut, transferIn);
            await db.SaveChangesAsync();
        }
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");

        async Task<(int Total, JsonElement[] Rows)> ReadAsync(string route)
        {
            using var response = await client.GetAsync(route);
            Assert.True(response.StatusCode == HttpStatusCode.OK, $"{route} {response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            return (body.GetProperty("totalCount").GetInt32(), body.GetProperty("items").EnumerateArray().ToArray());
        }
        static string? Text(JsonElement row, string name) => row.GetProperty(name).ValueKind == JsonValueKind.Null ? null : row.GetProperty(name).GetString();

        // Newest first, two per page: every page carries the balance after each of its movements.
        var expected = new (Guid Id, decimal Balance, string? Label)[]
        {
            (manual.Id, 9.5m, null), (shipped.Id, 7m, "Satış irsaliyesi SI-0007"), (transferOut.Id, 10m, "Depo transferi TR-0001"),
            (transferIn.Id, 15m, "Depo transferi TR-0001"), (opening.Id, 10m, null)
        };
        var seen = new List<JsonElement>();
        for (var page = 1; page <= 3; page++)
        {
            var (total, rows) = await ReadAsync($"/api/stock/items/{item.Id:D}/transactions?page={page}&pageSize=2");
            Assert.Equal(5, total);
            Assert.Equal(page == 3 ? 1 : 2, rows.Length);
            seen.AddRange(rows);
        }
        Assert.Equal(expected.Select(x => x.Id), seen.Select(x => x.GetProperty("id").GetGuid()));
        Assert.Equal(expected.Select(x => x.Balance), seen.Select(x => x.GetProperty("balanceAfter").GetDecimal()));
        Assert.Equal(expected.Select(x => x.Label), seen.Select(x => Text(x, "documentLabel")));
        var (dateFilteredTotal, dateFilteredRows) = await ReadAsync($"/api/stock/items/{item.Id:D}/transactions?from=2026-11-02&to=2026-11-03&pageSize=10");
        Assert.Equal(3, dateFilteredTotal);
        Assert.Equal(new[] { shipped.Id, transferOut.Id, transferIn.Id }, dateFilteredRows.Select(x => x.GetProperty("id").GetGuid()));
        Assert.Equal(new[] { 7m, 10m, 15m }, dateFilteredRows.Select(x => x.GetProperty("balanceAfter").GetDecimal()));
        Assert.All(seen, row => Assert.Equal("ADET", Text(row, "baseUnitCode")));
        Assert.Equal(("SalesDelivery", delivery.Id, "SI-0007"), (Text(seen[1], "documentType"), seen[1].GetProperty("documentId").GetGuid(), Text(seen[1], "documentCode")));
        Assert.Equal(("InventoryTransfer", transfer.Id), (Text(seen[2], "documentType"), seen[2].GetProperty("documentId").GetGuid()));
        Assert.Equal((JsonValueKind.Null, JsonValueKind.Null), (seen[0].GetProperty("documentType").ValueKind, seen[0].GetProperty("documentId").ValueKind));
        // The rows carry every column the catalog declares for the operation.
        Assert.True(ErpOperationCatalog.TryGet("stok.hareket.gecmisi", out var operation));
        Assert.All(operation.Result.Columns, column => Assert.True(seen[0].TryGetProperty(column.Code, out _), column.Code));

        // The per-warehouse route balances that warehouse only: 10 → 5 → 2 in the main warehouse.
        var (mainTotal, mainRows) = await ReadAsync($"/api/warehouses/{main.Id:D}/stock/{item.Id:D}/transactions?pageSize=10");
        Assert.Equal(3, mainTotal);
        Assert.Equal(new[] { 2m, 5m, 10m }, mainRows.Select(x => x.GetProperty("balanceAfter").GetDecimal()));
        Assert.Equal(new[] { "Satış irsaliyesi SI-0007", "Depo transferi TR-0001", null }, mainRows.Select(x => Text(x, "documentLabel")));

        // Another firm sees nothing of the card.
        client.DefaultRequestHeaders.Remove("X-Test-Tenant");
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantB.ToString("D"));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/stock/items/{item.Id:D}/transactions")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/warehouses/{main.Id:D}/stock/{item.Id:D}/transactions")).StatusCode);
    }

    [Fact]
    public async Task Frontend_fixture_matches_catalog()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var live = (await client.GetFromJsonAsync<JsonElement>("/api/custom-pages/erp-operations")).GetProperty("operations")
            .EnumerateArray().ToDictionary(x => x.GetProperty("name").GetString()!, x => JsonNode.Parse(x.GetRawText())!);
        var fixture = JsonNode.Parse(File.ReadAllText(Path.Combine(RepositoryRoot(), "frontend", "erp-web", "src", "system-pages",
            "inventoryStockCardOperations.fixture.json")))!["operations"]!.AsArray();
        var used = Queries().Select(x => (string)x["operation"]!).Distinct().Order(StringComparer.Ordinal);
        Assert.Equal(used, fixture.Select(x => (string)x!["name"]!).Order(StringComparer.Ordinal));
        foreach (var operation in fixture)
            Assert.True(JsonNode.DeepEquals(live[(string)operation!["name"]!], operation), (string)operation["name"]!);
    }

    // ---- Helpers ----

    private static string RepositoryRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            if (File.Exists(Path.Combine(directory.FullName, "AIERP.slnx"))) return directory.FullName;
        throw new InvalidOperationException("AIERP.slnx bulunamadı.");
    }

    private static JsonObject Definition() => JsonNode.Parse(SystemPageStandards.All[Key].DefinitionJson)!.AsObject();

    private static IEnumerable<JsonObject> Components() => Definition()["components"]!.AsArray().OfType<JsonObject>();

    private static IEnumerable<JsonObject> Queries() => Definition()["queries"]!.AsArray().OfType<JsonObject>();

    private static JsonObject Component(string id) =>
        Components().SingleOrDefault(x => (string)x["id"]! == id) ?? throw new Xunit.Sdk.XunitException($"Bileşen yok: {id}");

    private static JsonObject Props(string id) => Component(id)["props"]!.AsObject();

    private static JsonObject Query(string id) =>
        Queries().SingleOrDefault(x => (string)x["id"]! == id) ?? throw new Xunit.Sdk.XunitException($"Sorgu yok: {id}");

    private static IEnumerable<(string Name, string Binding)> Parameters(JsonObject query) =>
        query["parameters"]!.AsArray().OfType<JsonObject>().Select(x => ((string)x["name"]!, (string)x["binding"]!));

    private static string? Binding(string queryId, string parameter) =>
        Parameters(Query(queryId)).Where(x => x.Name == parameter).Select(x => x.Binding).SingleOrDefault();

    private static ErpOperation Operation(JsonObject query)
    {
        Assert.True(ErpOperationCatalog.TryGet((string)query["operation"]!, out var operation), (string)query["operation"]!);
        Assert.False(operation.Deprecated);
        return operation;
    }

    private static HashSet<string> Columns(string operation)
    {
        Assert.True(ErpOperationCatalog.TryGet(operation, out var found), operation);
        return found.Result.Columns.Select(x => x.Code).ToHashSet(StringComparer.Ordinal);
    }

    private static IEnumerable<KeyValuePair<string, string>> Pairs(JsonNode? node) => node is JsonArray
        ? Strings(node).Select(x => x.Split('=', 2)).Select(x => KeyValuePair.Create(x[0], x[1]))
        : [];

    private static string[] Strings(JsonNode? node) => node!.AsArray().Select(x => (string)x!).ToArray();
}
