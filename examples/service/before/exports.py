"""Builds customer data exports and hands them to the archive host."""

import hashlib
import subprocess

import requests
import yaml


def load_settings(path):
    with open(path) as handle:
        return yaml.load(handle, Loader=yaml.Loader)


def checksum(data):
    return hashlib.md5(data).hexdigest()


def fetch_customer(base_url, customer_id):
    response = requests.get(f"{base_url}/customers/{customer_id}", verify=False, timeout=10)
    response.raise_for_status()
    return response.json()


def upload(archive, host):
    subprocess.run(f"scp {archive} {host}:/exports/", shell=True, check=True)
