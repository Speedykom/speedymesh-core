import os
import threading
from collections import deque

user_instances = {}  # dictionary of user_id:instance_id
instances_lock = threading.Lock()
nb_instances = int(os.getenv("NB_HOP_INSTANCES", "2"))


class UniqueDeque(deque):
    def append(self, item):
        if item not in self:
            super().append(item)


waiting_queue = UniqueDeque()  # queue to handle waiting users
container_threads = {}  # dictionary of user_id:thread
available_instances = []  # list of available instances
