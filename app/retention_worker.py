"""Run in a separate process: python -m app.retention_worker --once or --loop."""
import argparse
import time
from app.retention import setup_retention, cleanup_expired


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--once',action='store_true')
    parser.add_argument('--loop',action='store_true')
    parser.add_argument('--interval-hours',type=float,default=24)
    args=parser.parse_args()
    if not args.once and not args.loop: parser.error('Choose --once or --loop')
    if args.interval_hours<=0: parser.error('interval must be positive')
    setup_retention()
    while True:
        print('Retention cleanup:',cleanup_expired(dry_run=False),flush=True)
        if args.once: break
        time.sleep(args.interval_hours*3600)

if __name__=='__main__': main()
