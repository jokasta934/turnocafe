"""Prepare a verified D1 export for reimport, preserving attachment bytes.

D1 exports BLOBs as hex SQL literals. Split attachment chunks so each SQL
statement stays below D1's statement-size limit. Source files stay unchanged.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys


def prepare(source_name, database_name, output_name):
    source, database, output = map(lambda name: Path(name).resolve(), (source_name, database_name, output_name))
    private = Path('.local').resolve()
    if any(private not in path.parents for path in (source, database, output)):
        raise ValueError('Los archivos deben estar dentro de .local/, fuera de Git.')
    if output.exists() or output in (source, database):
        raise ValueError('El archivo de destino debe ser nuevo.')
    manifest = json.loads(Path(str(database) + '.verification.json').read_text())
    if hashlib.sha256(source.read_bytes()).hexdigest() != manifest['inputSha256']:
        raise ValueError('El SQL no coincide con la restauración verificada.')
    os.umask(0o077)
    connection = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
    tables = {'tc_arcsa_attachment_chunks': 'attachment_id', 'tc_supplier_invoice_chunks': 'invoice_id'}
    emitted = set()
    counts = {}
    pattern = re.compile(r'^\s*INSERT\s+INTO\s+["`\[]?(tc_arcsa_attachment_chunks|tc_supplier_invoice_chunks)["`\]]?\s', re.I)
    try:
        with output.open('x', encoding='utf-8') as target:
            pending = ''
            for line in source.open(encoding='utf-8'):
                pending += line
                if not sqlite3.complete_statement(pending):
                    continue
                match = pattern.match(pending)
                if match:
                    table = match.group(1)
                    if table not in emitted:
                        emitted.add(table)
                        foreign = tables[table]
                        previous = None
                        position = 0
                        count = 0
                        for identity, _, data in connection.execute(f'SELECT {foreign},position,data FROM {table} ORDER BY {foreign},position'):
                            if identity != previous:
                                previous, position = identity, 0
                            quoted = connection.execute('SELECT quote(?)', (identity,)).fetchone()[0]
                            for at in range(0, len(data), 32768):
                                chunk = data[at:at + 32768]
                                target.write(f'INSERT INTO {table} ({foreign},position,data) VALUES({quoted},{position},X\'{chunk.hex()}\');\n')
                                position += 1
                                count += 1
                        counts[table] = count
                else:
                    if len(pending.encode()) > 90000:
                        raise ValueError('Hay otra instrucción demasiado grande; el respaldo original se conserva.')
                    target.write(pending)
                    if not pending.endswith('\n'):
                        target.write('\n')
                pending = ''
            if pending.strip():
                raise ValueError('El SQL exportado está incompleto.')
            for table in tables:
                if connection.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] and table not in emitted:
                    raise ValueError('No se reconocieron todas las instrucciones de archivos adjuntos.')
        os.chmod(output, 0o600)
        return counts
    finally:
        connection.close()


if __name__ == '__main__':
    try:
        if len(sys.argv) != 4:
            raise ValueError('Uso: python3 scripts/prepare-d1-backup.py .local/original.sql .local/restaurado.sqlite .local/compatible.sql')
        counts = prepare(*sys.argv[1:])
        print(json.dumps({'prepared': True, 'attachmentTables': len(counts)}))
    except Exception as error:
        print('No se pudo preparar el respaldo compatible. ' + (str(error) if isinstance(error, ValueError) else 'El diagnóstico no muestra datos privados.'), file=sys.stderr)
        sys.exit(1)
