"""Temporary, loopback-only Pi deployment. Run from a trusted checkout."""
import argparse
from pathlib import Path
import re
import select
import shlex
import subprocess as sp
import uuid

ROOT = Path(__file__).resolve().parents[1]
SSH = ['ssh', '-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
       '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=5', '-o', 'ControlPath=none']

START = '''set -eu
umask 077
cd "$RUNTIME_DIRECTORY"
mkdir app socket
tar --no-same-owner --no-same-permissions -xf - -C app
exec /usr/bin/bwrap --unshare-all --unshare-net --die-with-parent --new-session \
  --cap-drop ALL --clearenv --setenv MALLOC_ARENA_MAX 1 --setenv UV_THREADPOOL_SIZE 1 \
  --ro-bind /usr/lib /usr/lib --ro-bind /usr/bin/node /usr/bin/node --symlink usr/lib /lib \
  --dev /dev --proc /proc --ro-bind "$RUNTIME_DIRECTORY/app" /app \
  --bind "$RUNTIME_DIRECTORY/socket" /socket --chdir /app \
  /usr/bin/node --jitless --max-old-space-size=64 /app/server/local.cjs --ssh-test'''

CHECK = '''set -eu
cg=/sys/fs/cgroup$(systemctl --user show --value -p ControlGroup UNIT.service)
test "$(cat "$cg/cpu.max")" = "25000 100000"
cat /sys/class/thermal/thermal_zone0/temp
awk '/MemAvailable:/{print $2}' /proc/meminfo
for pid in $(cat "$cg/cgroup.procs"); do
  awk '/VmHWM:/{print $2}' /proc/$pid/status
done'''


def bundle():
    paths = ['index.html', 'manifest.webmanifest', 'sw.js', 'three.min.js',
             'wilhelm.mp3', 'server/local.cjs', 'server/telemetry.cjs',
             'icons/*.png', 'icons/*.svg', 'css/*.css', 'js/*.js']
    files = sp.check_output(['git', 'ls-files', '--', *paths], cwd=ROOT, text=True).splitlines()
    for name in files:
        path = ROOT / name
        if not path.is_file() or path.resolve() != path:
            raise RuntimeError(f'Unexpected file: {name}')
    data = sp.check_output(['tar', '-cf', '-', '--', *files], cwd=ROOT)
    if len(data) > 16_000_000:
        raise RuntimeError('Unexpectedly large deployment')
    return data


def run(host, test):
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]*', host):
        raise ValueError('Specify an SSH host alias')

    def remote(cmd):
        args = SSH + ['-o', 'ClearAllForwardings=yes', host, cmd]
        return sp.check_output(args, text=True, timeout=12).strip()

    unit = 'df44-' + uuid.uuid4().hex[:12]
    uid = int(remote('id -u'))
    if uid <= 0:
        raise RuntimeError('Refusing to run as root')
    socket = f'/run/user/{uid}/{unit}/socket/flight.sock'
    props = ['CPUQuota=25%', 'TasksMax=16', 'LimitAS=256M', 'LimitCORE=0',
             'LimitFSIZE=8M', 'LimitNOFILE=128', 'NoNewPrivileges=yes',
             'RuntimeMaxSec=300s', 'UMask=0077', 'RuntimeDirectory=' + unit,
             'RuntimeDirectoryMode=0700']
    start = ['systemd-run', '--user', '--wait', '--pipe', '--collect', '--unit=' + unit]
    start += ['--property=' + p for p in props] + ['/bin/sh', '-ec', START]
    archive = bundle()
    args = SSH + ['-o', 'ExitOnForwardFailure=yes', '-L', '127.0.0.1:18045:' + socket,
                  host, shlex.join(start)]

    def check():
        temp, available, *rss = map(int, remote(CHECK.replace('UNIT', unit)).splitlines())
        if not rss or temp >= 75000 or available <= 2097152 or sum(rss) >= 200 * 1024:
            raise RuntimeError('Pi resource guard triggered')

    runner = None
    with sp.Popen(args, stdin=sp.PIPE, stdout=sp.PIPE) as service:
        try:
            with service.stdin:
                service.stdin.write(archive)
            if not select.select([service.stdout], [], [], 20)[0] or \
                    service.stdout.readline().strip() != b'Private test socket ready':
                raise RuntimeError('Sandbox did not start')
            check()
            print('http://127.0.0.1:18045/ — Ctrl+C to stop; 5 minute lifetime', flush=True)
            if test:
                runner = sp.Popen(['node', 'tests/flight-gpu.cjs', '--ssh-test'], cwd=ROOT)
            while True:
                try:
                    return (runner or service).wait(timeout=5)
                except sp.TimeoutExpired:
                    if service.poll() is not None:
                        return 1 if test else service.returncode
                    check()
        finally:
            if runner and runner.poll() is None:
                runner.terminate()
                runner.wait(timeout=10)
            if service.poll() is None:
                remote('systemctl --user stop ' + unit + '.service')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('host', help='Trusted unprivileged SSH host alias without other forwards')
    parser.add_argument('--test', action='store_true', help='Run 20 GPU duels then stop')
    options = parser.parse_args()
    try:
        raise SystemExit(run(options.host, options.test))
    except KeyboardInterrupt:
        pass
