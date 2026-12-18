// Procedural infinite retro Unix / hardware terminal command generator.

(function (global) {
  'use strict';

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function randInt(min, max) {
    return Math.floor(rand(min, max + 1));
  }
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
  function hex(n, width) {
    return (n >>> 0).toString(16).padStart(width, '0');
  }
  function pad(str, len) {
    str = String(str);
    return str.length >= len ? str : str + ' '.repeat(len - str.length);
  }
  function lpad(str, len) {
    str = String(str);
    return str.length >= len ? str : ' '.repeat(len - str.length) + str;
  }

  const HOSTS = ['vt-relay01', 'vax-04', 'sun3-lab', 'dec-node7', 'kronos-2'];
  const USERS = ['ops', 'root', 'kerr', 'linus', 'ada'];
  const DIRS = ['~', '/usr/local/src', '/var/log', '/etc', '~/raster', '/opt/dsp'];

  const TYPO_PAIRS = {
    'ls -la': 'ls -al',
    'grep': 'grpe',
    'cat': 'cta',
    'sudo': 'sduo',
    'make': 'mkae',
    'hexdump': 'hexdmp',
    'python': 'pyhton',
    'netstat': 'nettsa',
    'dmesg': 'dmes',
    'clear': 'clera',
    'find': 'fnid',
    'uptime': 'uptmie',
    'ping': 'pign',
    'strings': 'strigns',
    'gcc': 'ggc'
  };

  function maybeTypo(cmd) {
    if (Math.random() > 0.34) return null;
    for (const key in TYPO_PAIRS) {
      const idx = cmd.indexOf(key);
      if (idx === 0 || (idx > 0 && cmd[idx - 1] === ' ')) {
        const wrong = TYPO_PAIRS[key];
        // Find first mismatch index
        let common = 0;
        while (common < key.length && common < wrong.length && key[common] === wrong[common]) {
          common++;
        }
        return {
          at: idx + wrong.length,
          wrong: cmd.slice(0, idx) + wrong,
          backspaces: wrong.length - common,
          rest: cmd.slice(idx + common)
        };
      }
    }
    return null;
  }

  function makeHexLines(baseAddr, rows) {
    const out = [];
    for (let i = 0; i < rows; i++) {
      const addr = hex(baseAddr + i * 16, 8);
      let left = '';
      let right = '';
      let ascii = '';
      for (let b = 0; b < 16; b++) {
        const val = Math.random() < 0.14
          ? 0x00
          : (Math.random() < 0.25 ? randInt(0x41, 0x7a) : randInt(0x00, 0xff));
        const h = hex(val, 2);
        if (b < 8) left += h + ' ';
        else right += h + ' ';
        ascii += (val >= 32 && val <= 126) ? String.fromCharCode(val) : '.';
      }
      out.push({
        text: `${addr}  ${left} ${right} |${ascii}|`,
        delay: rand(22, 58),
        dim: i % 2 === 1
      });
    }
    return out;
  }

  function makeBannerLines() {
    return [
      { text: '┌──────────────────────────────────────────────┐', delay: 25, bright: true },
      { text: '│  DIGITAL EQUIPMENT CORP.  VT220 COMPATIBLE   │', delay: 30, bright: true },
      { text: '│  KERNEL 4.3BSD-RENO  //  PHOSPHOR P3 ENGINE  │', delay: 30 },
      { text: '└──────────────────────────────────────────────┘', delay: 25, bright: true },
      { text: `last login: ${pick(['Mon','Tue','Wed','Thu','Fri'])} Dec ${randInt(10,28)} ${lpad(randInt(0,23),2)}:${lpad(randInt(0,59),2)}:${lpad(randInt(0,59),2)} on ttyS0`, delay: 40, dim: true },
      { text: '', delay: 40 }
    ];
  }

  const SCENARIOS = [
    function lsLa() {
      const dir = pick(['/var/log', '/usr/local/bin', '/etc/rc.d', './src', '/dev/shm']);
      const files = [
        ['drwxr-xr-x', 'root', 'wheel', '4096', 'Dec 18 09:12', '.'],
        ['drwxr-xr-x', 'root', 'wheel', '4096', 'Dec 14 22:04', '..'],
        ['-rw-r--r--', 'ops',  'staff', String(randInt(1200, 48000)), 'Dec 18 16:40', pick(['raster.c','phosphor.c','crt_lut.h'])],
        ['-rwxr-xr-x', 'ops',  'staff', String(randInt(32000, 98000)), 'Dec 18 16:41', pick(['vtsync','beamctl','scope_d'])],
        ['-rw-r-----', 'root', 'adm',   String(randInt(4000, 220000)), 'Dec 18 16:51', pick(['syslog','kern.log','ttyS0.cap'])],
        ['-rw-r--r--', 'ops',  'staff', String(randInt(512, 8192)), 'Dec 17 19:03', pick(['vt100.rom','font5x7.bin','config.mk'])],
        ['crw-rw----', 'root', 'tty',   '4,  0', 'Dec 18 08:00', 'tty0'],
        ['-rw-r--r--', 'ops',  'staff', String(randInt(200, 1900)), 'Dec 16 11:27', 'README.txt'],
      ];
      return {
        cmd: `ls -la ${dir}`,
        preDelay: 120,
        lines: [
          { text: `total ${randInt(96, 612)}`, delay: 40, dim: true },
          ...files.map(([perm, u, g, sz, dt, name], i) => ({
            text: `${perm}  ${lpad(i < 2 ? 4 : 1, 2)} ${pad(u,4)} ${pad(g,5)} ${lpad(sz,6)} ${dt} ${name}`,
            delay: rand(26, 62),
            bright: name.startsWith('v') || name.endsWith('.rom')
          }))
        ]
      };
    },

    function hexdumpScenario() {
      const addr = randInt(0x0010, 0x0fff) << 8;
      const dev = pick(['/dev/eeprom0', 'font5x7.rom', '/boot/vmlinux.hdr', 'lut_p3.bin']);
      return {
        cmd: `hexdump -C -s 0x${hex(addr, 6)} ${dev} | head -n 10`,
        preDelay: 180,
        lines: [
          ...makeHexLines(addr, 10),
          { text: `${hex(addr + 160, 8)}`, delay: 60, dim: true }
        ]
      };
    },

    function pingScenario() {
      const host = pick(['gate.arpa.net', 'vax-04.local', 'relay.backbone', '10.0.4.12']);
      const ip = `${randInt(10, 192)}.${randInt(0, 255)}.${randInt(1, 254)}.${randInt(2, 240)}`;
      const lines = [
        { text: `PING ${host} (${ip}): 56 data bytes`, delay: 90, bright: true }
      ];
      let sum = 0;
      let min = 999, max = 0;
      const count = 5;
      for (let seq = 1; seq <= count; seq++) {
        const rtt = rand(0.42, 18.7);
        sum += rtt;
        if (rtt < min) min = rtt;
        if (rtt > max) max = rtt;
        lines.push({
          text: `64 bytes from ${ip}: icmp_seq=${seq} ttl=64 time=${rtt.toFixed(2)} ms`,
          delay: rand(220, 340)
        });
      }
      lines.push({ text: `--- ${host} ping statistics ---`, delay: 90, dim: true });
      lines.push({ text: `${count} packets transmitted, ${count} received, 0% packet loss`, delay: 60 });
      lines.push({ text: `rtt min/avg/max = ${min.toFixed(2)}/${(sum / count).toFixed(2)}/${max.toFixed(2)} ms`, delay: 80, bright: true });
      return { cmd: `ping -c ${count} ${host}`, preDelay: 150, lines };
    },

    function compileScenario() {
      const target = pick(['raster', 'beam_ctl', 'synth_dsp', 'vt_core']);
      return {
        cmd: `gcc -O2 -Wall -o ${target} ${target}.c crt_rom.c -lm`,
        preDelay: 220,
        lines: [
          { text: `${target}.c: In function 'flush_scanline':`, delay: 110, dim: true },
          { text: `${target}.c:${randInt(42,188)}:14: warning: unused variable 'decay_prev'`, delay: 90 },
          { text: `ld: linking 2 object modules -> ./${target}`, delay: 180, dim: true },
          { text: `text=${randInt(14200, 48800)}  data=${randInt(1024, 6144)}  bss=${randInt(256, 2048)}  ok`, delay: 90, bright: true }
        ]
      };
    },

    function dmesgScenario() {
      let t = rand(0.012, 1.4);
      const msgs = [
        `ttyS0 at I/O 0x3f8 (irq = 4) is a 16550A`,
        `fb0: phosphor P3 monochrome 80x24 raster`,
        `clk: calibrated horizontal sync @ 15.734 kHz`,
        `clk: vertical refresh locked @ 59.94 Hz`,
        `ram0: parity check passed (${randInt(512, 4096)}K OK)`,
        `net0: ethernet link up 10baseT full-duplex`,
        `dma1: ring buffer allocated at 0x${hex(randInt(0x1000, 0x9fff) << 4, 8)}`,
        `vt220: loaded 5x7 matrix char-gen ROM v2.4`,
        `watchdog: armed, interval = 1200ms`
      ];
      return {
        cmd: 'dmesg | tail -n 9',
        preDelay: 110,
        lines: msgs.map((m, i) => {
          t += rand(0.03, 0.34);
          return {
            text: `[${lpad(t.toFixed(6), 10)}] ${m}`,
            delay: rand(35, 85),
            bright: i === 1 || i === 7,
            dim: i === 0 || i === 8
          };
        })
      };
    },

    function sineWaveScenario() {
      const freq = rand(0.24, 0.42);
      const phase = rand(0, Math.PI * 2);
      const rows = 9;
      const width = 44;
      const lines = [
        { text: `sampling ch0 @ 48.0 kHz  (f=${(freq * 1000).toFixed(0)} Hz)`, delay: 80, dim: true }
      ];
      for (let r = 0; r < rows; r++) {
        const yTarget = 1 - (r / (rows - 1)) * 2;
        let row = lpad(yTarget.toFixed(1), 4) + ' │';
        for (let x = 0; x < width; x++) {
          const val = Math.sin(x * freq + phase) * 0.92;
          const dist = Math.abs(val - yTarget);
          if (dist < 0.14) row += '█';
          else if (dist < 0.28) row += '▒';
          else if (r === Math.floor(rows / 2)) row += '─';
          else row += ' ';
        }
        lines.push({ text: row, delay: 46, bright: r === Math.floor(rows / 2) });
      }
      lines.push({ text: '     └────────────────────────────────────────────', delay: 40, dim: true });
      return { cmd: './scope --ch0 --frames=1 --ascii', preDelay: 160, lines };
    },

    function grepScenario() {
      const term = pick(['PHOSPHOR', 'SCANLINE', 'VSYNC_IRQ', 'BAUD_9600']);
      const hits = [
        `src/crt.c:${randInt(18, 90)}:  #define ${term}_DECAY 0.915f`,
        `src/crt.c:${randInt(100, 220)}:  emit_raster_line(beam, ${term}_MODE);`,
        `src/tty.c:${randInt(40, 140)}:  if (flags & ${term}_LOCK) wait_blank();`,
        `include/hw.h:${randInt(12, 60)}:  extern const uint8_t ${term}_LUT[256];`,
        `src/boot.c:${randInt(8, 70)}:  kprintf("init: %s active\\n", "${term}");`
      ];
      return {
        cmd: `grep -rn "${term}" ./src ./include`,
        preDelay: 150,
        lines: hits.map((h) => ({ text: h, delay: rand(35, 75), bright: h.includes('define') }))
      };
    },

    function memtestScenario() {
      const total = 24;
      const lines = [
        { text: 'MEMTEST-86  BANK 0: 0x00000000 - 0x00FFFFFF', delay: 80, bright: true }
      ];
      for (let i = 1; i <= 6; i++) {
        const pct = Math.round((i / 6) * 100);
        const filled = Math.round((i / 6) * total);
        const bar = '█'.repeat(filled) + '░'.repeat(total - filled);
        lines.push({
          text: `pattern 0xAA55  [${bar}] ${lpad(pct, 3)}%`,
          delay: 145,
          replace: i > 1,
          bright: i === 6
        });
      }
      lines.push({ text: 'pass 1/1 complete: 0 errors detected', delay: 90, bright: true });
      return { cmd: './diag --memtest --quick', preDelay: 160, lines };
    },

    function psScenario() {
      return {
        cmd: 'ps aux | head -n 7',
        preDelay: 120,
        lines: [
          { text: 'USER   PID %CPU %MEM   VSZ  RSS TTY   STAT COMMAND', delay: 40, bright: true },
          { text: `root     1  0.0  0.4  2412  812 ?     Ss   /sbin/init`, delay: 32, dim: true },
          { text: `root   ${randInt(110, 290)}  0.8  1.2  4820 1940 ttyS0 Ss   /usr/sbin/getty 9600`, delay: 32 },
          { text: `ops    ${randInt(310, 590)}  3.4  2.9  8192 4120 tty0  R+   ./raster --live`, delay: 32, bright: true },
          { text: `ops    ${randInt(610, 890)}  1.1  1.5  5120 2280 tty0  S    -sh`, delay: 32 },
          { text: `daemon ${randInt(900, 999)}  0.2  0.7  3200 1044 ?     Sl   /sbin/syslogd -m 0`, delay: 32, dim: true }
        ]
      };
    },

    function unameUptimeScenario() {
      const days = randInt(4, 312);
      const hrs = randInt(0, 23);
      const mins = randInt(10, 59);
      return {
        cmd: 'uname -a && uptime',
        preDelay: 100,
        lines: [
          { text: `BSD ${pick(HOSTS)} 4.3-RENO #${randInt(12, 88)} vax/780 Dec 18 1988`, delay: 45, bright: true },
          { text: `16:${lpad(randInt(10, 59), 2)}:${lpad(randInt(10, 59), 2)} up ${days} days, ${hrs}:${mins}, 1 user, load: ${rand(0.05, 0.92).toFixed(2)}, ${rand(0.08, 0.65).toFixed(2)}`, delay: 55 }
        ]
      };
    },

    function netstatScenario() {
      return {
        cmd: 'netstat -an | grep LISTEN',
        preDelay: 130,
        lines: [
          { text: 'tcp4   0   0  0.0.0.0.22      *.*      LISTEN', delay: 35 },
          { text: 'tcp4   0   0  0.0.0.0.23      *.*      LISTEN', delay: 35, dim: true },
          { text: 'tcp4   0   0  127.0.0.1.514   *.*      LISTEN', delay: 35 },
          { text: 'tcp4   0   0  10.0.4.12.8080  *.*      LISTEN', delay: 35, bright: true },
          { text: 'udp4   0   0  0.0.0.0.123     *.*      *.*', delay: 35, dim: true }
        ]
      };
    },

    function catCodeScenario() {
      return {
        cmd: 'cat -n crt_sync.c | head -n 9',
        preDelay: 140,
        lines: [
          { text: '   1  #include <stdint.h>', delay: 30, dim: true },
          { text: '   2  #define BEAM_GAIN  1.42f', delay: 30 },
          { text: '   3  #define DECAY_TAU  0.094f', delay: 30 },
          { text: '   4  ', delay: 20 },
          { text: '   5  void beam_step(uint8_t *row, int cols) {', delay: 34, bright: true },
          { text: '   6    for (int x = 0; x < cols; x++) {', delay: 30 },
          { text: '   7      float lum = row[x] * BEAM_GAIN;', delay: 30 },
          { text: '   8      dac_write_phosphor(x, lum);', delay: 30, bright: true },
          { text: '   9    }', delay: 30 },
        ]
      };
    },

    function tarScenario() {
      const yr = randInt(1984, 1994);
      const files = [
        'rom/vt100_cg.bin',
        'rom/vt220_bold.bin',
        'src/h_sync.asm',
        'src/phosphor_p3.lut',
        'doc/service_manual.txt',
        'Makefile'
      ];
      return {
        cmd: `tar -tzvf archive_${yr}.tar.gz`,
        preDelay: 160,
        lines: files.map((f) => ({
          text: `-rw-r--r-- ops/lab ${lpad(randInt(640, 32768), 6)} ${yr}-0${randInt(1,9)}-${randInt(10,28)} ${f}`,
          delay: rand(35, 70)
        }))
      };
    },

    function clearScenario() {
      return {
        cmd: 'clear',
        preDelay: 120,
        clearAfter: true,
        lines: makeBannerLines()
      };
    }
  ];

  class CommandEngine {
    constructor() {
      this.host = pick(HOSTS);
      this.user = pick(USERS);
      this.dir = pick(DIRS);
      this.lastIdx = -1;
      this.cmdCount = 0;
    }

    getPrompt() {
      return `${this.user}@${this.host}:${this.dir}$ `;
    }

    next() {
      this.cmdCount++;
      // Periodically run clear so the phosphor afterglow & fresh banner shine
      if (this.cmdCount % 8 === 0) {
        this.dir = pick(DIRS);
        const s = SCENARIOS[SCENARIOS.length - 1]();
        s.prompt = this.getPrompt();
        s.typo = maybeTypo(s.cmd);
        return s;
      }

      let idx;
      do {
        idx = Math.floor(Math.random() * (SCENARIOS.length - 1));
      } while (idx === this.lastIdx && SCENARIOS.length > 2);
      this.lastIdx = idx;

      if (Math.random() < 0.28) {
        this.dir = pick(DIRS);
      }
      const s = SCENARIOS[idx]();
      s.prompt = this.getPrompt();
      s.typo = maybeTypo(s.cmd);
      return s;
    }

    initialBanner() {
      return makeBannerLines();
    }
  }

  global.CommandEngine = CommandEngine;
})(window);
