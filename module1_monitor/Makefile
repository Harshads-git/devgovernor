CC ?= gcc
CFLAGS ?= -Wall -Wextra -O2 -std=c99 -D_POSIX_C_SOURCE=200809L -I../common
TARGET = monitor
SRC = monitor.c
COMMON_SRCS = ../common/proc_util.c ../common/json_util.c
COMMON_HDRS = ../common/proc_util.h ../common/json_util.h

all: $(TARGET)

$(TARGET): $(SRC) $(COMMON_SRCS) $(COMMON_HDRS)
	$(CC) $(CFLAGS) -o $(TARGET) $(SRC) $(COMMON_SRCS)

clean:
	rm -f $(TARGET) *.o

.PHONY: all clean
