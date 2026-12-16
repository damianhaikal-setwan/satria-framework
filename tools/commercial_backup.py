#!/usr/bin/env python3
"""Optional operator-hosted DB backup helper; no automatic scheduler/Storage backup.
Requires pg_dump and pg_restore; use PG* environment and a private .pgpass.
"""
import argparse, hashlib, os, shutil, subprocess, tempfile
from datetime import datetime, timezone
from pathlib import Path


def backup(directory: Path) -> Path:
    if not all(os.environ.get(k) for k in ('PGHOST','PGDATABASE','PGUSER')):
        raise SystemExit('Set PGHOST, PGDATABASE, PGUSER; use .pgpass or a secret manager.')
    if os.environ.get('PGSSLMODE') not in ('verify-full','verify-ca'):
        raise SystemExit('Use verified TLS (PGSSLMODE=verify-full or verify-ca).')
    if not shutil.which('pg_dump') or not shutil.which('pg_restore'):
        raise SystemExit('pg_dump and pg_restore required.')
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if directory.stat().st_mode & 0o077:
        raise SystemExit('Backup directory must not be readable/writable by group or others (chmod 700).')
    with tempfile.TemporaryDirectory(prefix='.satria-', dir=directory) as temp:
        stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        archive=Path(temp)/'database.dump'
        subprocess.run(['pg_dump','--no-password','--format=custom','--file',str(archive)],check=True)
        archive.chmod(0o600)
        if archive.stat().st_size==0: raise RuntimeError('Empty backup')
        subprocess.run(['pg_restore','--list',str(archive)],check=True,stdout=subprocess.DEVNULL)
        with archive.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
        target=directory/f'satria-{stamp}.dump'
        checksum=directory/f'{target.name}.sha256'
        # Hard-link fails on collision, never overwrites a prior archive.
        os.link(archive,target)
        with checksum.open('x') as f:
            checksum.chmod(0o600); f.write(f'{digest}  {target.name}\n')
        return target

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,required=True)
    os.umask(0o077)
    print('Archive verified structurally:',backup(parser.parse_args().output))
