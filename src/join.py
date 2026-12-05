# join.py — cruza los bytecodes detectados con las direcciones desplegadas
import duckdb, json, sys, os

BASE = os.environ.get("CENSUS_DIR", ".")
os.chdir(BASE)

hits = {}
with open("hits.jsonl", "r", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        o = json.loads(line)
        hits[o["h"].lower()] = o["calls"]
print(f"bytecodes con llamadas al precompilado: {len(hits)}")

con = duckdb.connect()
con.execute("PRAGMA threads=8")

# leer contracts.csv y auto-detectar la columna de hash
con.execute("CREATE TABLE contracts AS SELECT * FROM read_csv_auto('contracts.csv')")
cols = [r[0] for r in con.execute("DESCRIBE contracts").fetchall()]
print("columnas contracts.csv:", cols)
hcol = next((c for c in cols if "hash" in c.lower()), cols[0])
print("columna de hash usada:", hcol)

n_contracts = con.execute("SELECT count(*) FROM contracts").fetchone()[0]
print(f"despliegues totales en el dump: {n_contracts:,}")
muestra = con.execute(f'SELECT "{hcol}" FROM contracts LIMIT 1').fetchone()[0]
print(f"muestra de hash en contracts.csv: {repr(muestra)}")

con.execute("CREATE TABLE hits(h VARCHAR, calls INTEGER)")
con.executemany("INSERT INTO hits VALUES (?, ?)", list(hits.items()))

# normalizar: quedarse con los ultimos 64 chars hex de cada lado
q = f"""
SELECT count(*) AS deploys,
       count(DISTINCT c."{hcol}") AS unique_bytecodes,
       coalesce(sum(h.calls), 0) AS call_sites
FROM contracts c
JOIN hits h ON lower(right(c."{hcol}", 64)) = h.h
"""
deploys, uniq, sites = con.execute(q).fetchone()
print("\n=== RESULTADO ===")
print(f"despliegues (direcciones) cuyo bytecode llama al precompilado 0x01: {deploys:,}")
print(f"bytecodes distintos implicados: {uniq:,}")
print(f"suma de sitios de llamada en esos despliegues: {sites:,}")
pct = 100.0 * deploys / n_contracts if n_contracts else 0
print(f"porcentaje de despliegues: {pct:.2f}%")

print("\n=== TOP 15 bytecodes por cantidad de despliegues ===")
top = con.execute(f"""
SELECT c."{hcol}" AS hash, count(*) AS n, any_value(h.calls) AS calls
FROM contracts c JOIN hits h ON lower(right(c."{hcol}", 64)) = h.h
GROUP BY 1 ORDER BY n DESC LIMIT 15
""").fetchall()
for hash_, n, calls in top:
    print(f"  {n:>7,} despliegues  calls={calls}  {hash_}")

# distribucion de sitios de llamada
print("\n=== distribucion de sitios por bytecode ===")
dist = con.execute("""
SELECT calls, count(*) FROM hits GROUP BY 1 ORDER BY 1 LIMIT 12
""").fetchall()
for c, n in dist:
    print(f"  {c} sitios: {n:,} bytecodes")
