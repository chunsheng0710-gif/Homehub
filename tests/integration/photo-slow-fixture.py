# Deliberately slow synthetic subprocess; never used by the application.
import sys
import time

sys.stdin.buffer.read()
time.sleep(60)
