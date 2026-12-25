.PHONY: all build clean test demo run-monitor run-dashboard run-web

all: build

build:
	$(MAKE) -C module1_monitor
	$(MAKE) -C module2_governor

clean:
	$(MAKE) -C module1_monitor clean
	$(MAKE) -C module2_governor clean
	rm -f tests/test_common data/processes.json data/processes.json.tmp data/actions.jsonl

test: build
	gcc -Wall -Wextra -Werror -O2 -std=c99 -D_POSIX_C_SOURCE=200809L -Icommon \
		-o tests/test_common tests/test_common.c \
		common/proc_util.c common/cfs_weights.c common/json_util.c
	./tests/test_common
	python3 tests/test_all.py
	python3 tests/test_monitor.py
	python3 tests/test_governor.py
	python3 tests/test_dashboard.py
	python3 tests/test_web_api.py

demo: build
	bash scripts/demo.sh

run-monitor: build
	./module1_monitor/monitor --output data/processes.json --interval 1

run-dashboard:
	python3 module3_analytics/dashboard.py --input data/processes.json --history data/actions.jsonl

run-web:
	python3 web/server.py --port 8080
