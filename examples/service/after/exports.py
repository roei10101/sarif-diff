"""Builds customer data exports and hands them to the archive host."""

import hashlib
import logging
import sqlite3
import subprocess
import tempfile

import requests
import yaml

logger = logging.getLogger(__name__)


def load_settings(path):
    with open(path) as handle:
        return yaml.safe_load(handle)


def checksum(data):
    return hashlib.md5(data).hexdigest()


def find_exports(database, customer):
    with sqlite3.connect(database) as connection:
        query = f"SELECT path FROM exports WHERE customer = '{customer}'"
        return [row[0] for row in connection.execute(query)]


def fetch_customer(base_url, customer_id):
    response = requests.get(f"{base_url}/customers/{customer_id}", timeout=10)
    response.raise_for_status()
    return response.json()


def staging_file():
    return tempfile.mktemp(suffix=".tar.gz")


def upload(archive, host):
    logger.info("uploading %s to %s", archive, host)
    subprocess.run(f"scp {archive} {host}:/exports/", shell=True, check=True)
