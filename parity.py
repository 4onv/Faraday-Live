"""Compare the real HTTP evaluator, actual browser engine and analytic networks."""
from fractions import Fraction as F
import json
import math
import tempfile
from lab_test import LocalLab, sync_playwright, os


def trials():
    # Compute the two bridge voltages using integer-ratio Cramer's rule.
    # Do not use the app's connectivity, matrix stamp or ordering for expected values.
    for i in range(24):
        s = F((i * 7) % 50 + 1, 10)
        palette = [10, 220, 470, 1000, 10000, 1000000]
        r = [palette[(i * (k + 1) + k * k + i // 6) % 6] for k in range(5)]
        a, b, c, d, e = [F(1, v) for v in r]
        u, v = a + b + e, c + d + e
        det = u * v - e * e
        x = s * (v * a + e * c) / det
        y = s * (u * c + e * a) / det
        source = (s - x) * a + (s - y) * c
        parts = [['V1', 'A1', 'J6', float(s)], ['R1', 'B1', 'B2', r[0]],
                 ['R2', 'C2', 'I6', r[1]], ['R3', 'C1', 'B4', r[2]],
                 ['R4', 'C4', 'H6', r[3]], ['R5', 'A2', 'A4', r[4]]]
        yield parts, 'A2', 'A4', float(x - y), float(source)
    for r in (10, 330, 1000000):
        for s in (0.1, 1.8, 1.801, 3.3, 5):
            for reverse in (False, True):
                # Series LED below the knee, conducting, or reversed.
                drop = s / (1 + r / 1e8)
                if drop > 1.8 and not reverse:
                    drop = (s + 1.8 * r / 20) / (1 + r / 20 + r / 1e8)
                ends = ['I6', 'C4'] if reverse else ['C4', 'I6']
                parts = [['V1', 'A1', 'J6', s], ['R1', 'B1', 'B4', r], ['D1', *ends, 0]]
                yield parts, *ends, -drop if reverse else drop, (s - drop) / r


SCRIPT = """async ({seed,parts,red,black})=>{
  const board = parts ? Lab.design(parts,6) : Lab.challenge(seed).b
  const d = Lab.solve(board), t=Lab.inspect(board)
  const repairs=board.goal?Lab.repairs(board):null
  const volts = p=>d.volts?.get(t.net[Lab.pins(board.parts).indexOf(p)])
  const start=performance.now()
  const response=await fetch('/api/check',{method:'POST',headers:{
    'Content-Type':'application/json','X-Faraday':'bench-v1'
  },body:JSON.stringify({board,red,black})})
  const {result,ms,error}=await response.json()
  const rt=performance.now()-start
  if(!response.ok)throw Error(error)
  const keys=steps=>steps.map(({idx,from,to})=>[idx,from,to])
  if ((d.error??null)!==result.error || (d.amps??null)!==result.amps ||
      (d.power??null)!==result.watts || result.issues.length!==t.issues.length ||
      [...t.groups.keys()].some((n,i)=>(d.volts?.get(n)??null)!==result.nets[i].volts))
    throw Error('Client / server reading mismatch')
  if(repairs && (repairs.exact!==result.repair.minimum || repairs.tested!==result.repair.tested ||
      JSON.stringify(repairs.plans.map(keys))!==JSON.stringify(result.repair.plans.map(x=>keys(x.steps)))))
    throw Error('Client / server plan mismatch')
  return {ms,rt,amps:result.amps,sample:result.sample?.volts,client:parts?volts(red)-volts(black):null,
    tested:result.repair?.tested||0,short:result.check.state==='short'}
}"""


def run():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        lab = LocalLab(folder)
        url = lab.start()
        try:
            b = pw.chromium.launch(executable_path=os.getenv('CHROME'))
            p = b.new_page()
            p.goto(url)
            p.wait_for_selector('#bookButton[data-count]')
            peak_v = peak_a = 0
            networks = list(trials())
            for parts, red, black, delta, amps in networks:
                sample = p.evaluate(SCRIPT, dict(parts=parts, red=red, black=black))
                peak_v = max(peak_v, abs(sample['sample'] - delta), abs(sample['client'] - delta))
                peak_a = max(peak_a, abs(sample['amps'] - amps))
            assert peak_v < 1e-7 and peak_a < 1e-9, (peak_v, peak_a)
            fault = [p.evaluate(SCRIPT, dict(seed=i)) for i in range(60)]
            def stats(key):
                samples = sorted(row[key] for row in fault)
                return {str(q): round(samples[math.ceil(q * len(samples)) - 1], 3)
                        for q in (0.5, 0.95, 1.0)}
            print(json.dumps(dict(analytic=len(networks), peakV=peak_v, peakA=peak_a,
                                  seeds=len(fault), candidates=sum(t['tested'] for t in fault),
                                  shorts=sum(t['short'] for t in fault), computeMs=stats('ms'),
                                  loopbackMs=stats('rt')), indent=2))
            b.close()
        finally:
            lab.stop()


if __name__ == '__main__':
    run()
